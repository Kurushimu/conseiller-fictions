"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { isMine } from "@/lib/platforms";
import { prefsRemplies } from "@/lib/prefs";
import type { Profile, Provider, Recommendation, RecommendResult } from "@/lib/types";
import { SLOT_LABEL } from "@/lib/ui";

const RACCOURCIS = [
  "20 minutes", "Un film ce soir", "Une série à binger", "Un long projet", "Une lecture",
  "Cerveau éteint", "Concentré", "Envie d'être bousculé",
  "Seul", "Entre amis", "Avant de dormir",
  "Épique", "Chill", "Sombre", "Drôle", "Émouvant", "Tendu",
];

/** « claude-sonnet-5-5 » → « Sonnet 5.5 » (l'identifiant brut est dans les logs du serveur). */
function nomModele(ids: string[]): string {
  return ids
    .map((id) => {
      const m = id.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/);
      if (!m) return id;
      return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
    })
    .join(" + ");
}

function Providers({ titre, list, mine }: { titre: string; list: Provider[]; mine: string[] }) {
  if (!list.length) return null;
  return (
    <div>
      <span className="muted">{titre} : </span>
      {list.map((p) => (
        <span key={p.nom} className={`prov ${isMine(p.nom, mine) ? "mine" : ""}`}>
          {p.logo && <img src={p.logo} alt="" />}
          {p.nom}
        </span>
      ))}
    </div>
  );
}

function categorieOf(r: Recommendation): "film" | "serie" | "livre" {
  if (r.tmdb_media === "movie") return "film";
  if (r.tmdb_media === "tv") return "serie";
  const f = r.format.toLowerCase();
  if (f.includes("film")) return "film";
  if (f.includes("série") || f.includes("serie")) return "serie";
  return "livre";
}

function RecoCard({ r, mine }: { r: Recommendation; mine: string[] }) {
  const [saved, setSaved] = useState<string | null>(null);
  const cat = categorieOf(r);

  async function addToJournal(statut: string) {
    const ok = await api("/api/journal", {
      method: "POST",
      body: JSON.stringify({
        categorie: cat,
        titre: r.titre_vf,
        type: null,
        statut,
        progression: null,
        note: null,
        plu: null,
        deplu: null,
        possede: false,
        support: null,
        possede_detail: null,
        tmdb_id: r.tmdb_id,
        tmdb_media: r.tmdb_media,
      }),
    }).then(() => true, () => false);
    setSaved(ok ? statut : "erreur");
  }

  const d = r.dispo;
  const rien = d && !d.abonnement.length && !d.location.length && !d.achat.length;

  return (
    <div className="card">
      <div className={`slot ${r.slot}`}>{SLOT_LABEL[r.slot]}</div>
      <div className="reco" style={{ marginTop: 8 }}>
        {r.poster ? <img className="poster" src={r.poster} alt="" /> : <div className="noposter">{cat === "livre" ? "📚" : "🎬"}</div>}
        <div>
          <h2>{r.titre_vf}</h2>
          {r.titre_vo && r.titre_vo !== r.titre_vf && <div className="meta">{r.titre_vo}</div>}
          <div className="meta">
            {[r.annee, r.format, r.duree].filter(Boolean).join(" · ")}
          </div>
          <div className="tags">
            {r.sous_genres.map((g) => (
              <span key={g} className="tag">{g}</span>
            ))}
          </div>
        </div>
      </div>
      <p className="why">{r.pourquoi}</p>
      {r.avertissement && <div className="warn">⚠️ {r.avertissement}</div>}
      <div className="dispo">
        {d && !rien ? (
          <>
            <Providers titre="Abonnement" list={d.abonnement} mine={mine} />
            <Providers titre="Location" list={d.location} mine={mine} />
            <Providers titre="Achat" list={d.achat} mine={mine} />
            <div className="attrib">
              Disponibilités en Belgique : JustWatch{d.lien && <> · <a href={d.lien} target="_blank" rel="noreferrer">détails</a></>}
            </div>
          </>
        ) : (
          <div>
            <span className="muted">Où le trouver : </span>
            {r.ou_le_trouver}
            {rien && <div className="attrib">Aucune offre trouvée en Belgique sur TMDB pour l'instant.</div>}
          </div>
        )}
      </div>
      <div className="actions">
        {saved ? (
          <span className="muted">{saved === "erreur" ? "Erreur d'enregistrement" : `Ajouté au journal : ${saved}`}</span>
        ) : (
          <>
            <button className="ghost" onClick={() => addToJournal("À voir / lire")}>+ Ma liste</button>
            <button className="ghost" onClick={() => addToJournal(cat === "livre" ? "Lu" : "Vu")}>
              Déjà {cat === "livre" ? "lu" : "vu"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export default function Home() {
  const [envie, setEnvie] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecommendResult | null>(null);
  const [mine, setMine] = useState<string[]>([]);
  const [aConfigurer, setAConfigurer] = useState(false);

  useEffect(() => {
    api<Profile>("/api/profile").then(
      (p) => {
        setMine(p.plateformes ?? []);
        setAConfigurer(!prefsRemplies(p.prefs));
      },
      () => {},
    );
  }, []);

  function toggle(chip: string) {
    setEnvie((e) => (e.includes(chip) ? e.replace(new RegExp(`\\s*·?\\s*${chip}`), "").trim() : e ? `${e} · ${chip}` : chip));
  }

  async function submit() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api<RecommendResult>("/api/recommend", { method: "POST", body: JSON.stringify({ envie }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <h1>Qu&apos;est-ce qui te ferait envie ?</h1>
      <p className="sub">Temps dispo, énergie, ambiance, format… ou un « comme X mais avec Y, sans Z ».</p>
      {aConfigurer && (
        <div className="card">
          ✨ Pour des recos qui te ressemblent, commence par <a href="/profil">configurer ton profil de goûts</a> (2 minutes).
        </div>
      )}
      <textarea
        value={envie}
        onChange={(e) => setEnvie(e.target.value)}
        placeholder="Ex. : un film ce soir, épique, avec des personnages qui construisent un empire, pas trop long"
      />
      <div className="chips">
        {RACCOURCIS.map((c) => (
          <button key={c} className={`chip ${envie.includes(c) ? "on" : ""}`} onClick={() => toggle(c)}>
            {c}
          </button>
        ))}
      </div>
      <button onClick={submit} disabled={loading || !envie.trim()} style={{ width: "100%" }}>
        {loading ? (<><span className="spinner" />Le conseiller réfléchit…</>) : "Trouve-moi quelque chose"}
      </button>
      {loading && <p className="muted" style={{ textAlign: "center" }}>Ça prend souvent 20 à 40 secondes.</p>}
      {error && <p className="error">{error}</p>}

      {result && (
        <>
          {result.mot_du_conseiller && <p style={{ marginTop: 20 }}>{result.mot_du_conseiller}</p>}
          {result.recommandations.map((r) => (
            <RecoCard key={r.slot + r.titre_vf} r={r} mine={mine} />
          ))}
          {result.rappel_liste && (
            <div className="card">📌 Dans ta liste « À voir », ça colle aussi : <strong>{result.rappel_liste}</strong></div>
          )}
          {result.question && <div className="card">💬 {result.question}</div>}
          {result.exclus.length > 0 && (
            <details>
              <summary>{result.exclus.length} proposition(s) écartée(s) par les garde-fous</summary>
              <ul className="muted">
                {result.exclus.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </details>
          )}
          <p className="attrib">
            {nomModele(result.usage.modeles)}
            {result.usage.fallback && " (modèle de secours utilisé)"} ·{" "}
            {(result.usage.input + result.usage.cache_read + result.usage.cache_write + result.usage.output).toLocaleString("fr-BE")} tokens
            {result.usage.cout_usd !== null && ` · ≈ ${result.usage.cout_usd.toLocaleString("fr-BE", { maximumFractionDigits: 3 })} $`}
            <br />
            Tokens : {result.usage.input} entrée, {result.usage.cache_read} lus en cache, {result.usage.cache_write} mis en cache, {result.usage.output} sortie.
          </p>
        </>
      )}
    </>
  );
}
