"use client";

import { useEffect, useState } from "react";
import { AvisRapide, Fait, ModeBadge, type Defaire, nomModele, QuotaLigne, RecoCard, type QuotaInfo } from "@/components/RecoCard";
import { api } from "@/lib/client";
import { ecrireFiltre, lireFiltre } from "@/lib/filtrePlateformes";
import { categoriesActives, prefsRemplies } from "@/lib/prefs";
import type { Categorie, Profile, Recommendation, RecommendResult } from "@/lib/types";

/** L'envie du moment se dit ici, au moment de la reco (pas dans le profil). */
const RACCOURCIS: { groupe: string; items: string[] }[] = [
  { groupe: "Quoi", items: ["Un film ce soir", "Une série à binger", "Une lecture"] },
  { groupe: "Temps", items: ["20 minutes", "Une soirée", "Un long projet"] },
  { groupe: "Énergie", items: ["Cerveau éteint", "Concentré", "Envie d'être bousculé"] },
  { groupe: "Contexte", items: ["Seul", "Entre amis", "Avant de dormir"] },
  { groupe: "Ambiance", items: ["Épique", "Chill", "Sombre", "Drôle", "Émouvant", "Tendu"] },
];

/** Raccourcis propres à une famille : cachés s'il ne l'a pas cochée dans son profil. */
const RACCOURCI_FAMILLE: Record<string, Categorie> = { "Un film ce soir": "film", "Une série à binger": "serie", "Une lecture": "livre" };

/** À la visite suivante : « Tu as regardé… ? » pour les recos pas encore notées. */
function Rappels() {
  const [recos, setRecos] = useState<Recommendation[]>([]);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [faits, setFaits] = useState<Record<string, { texte: string; defaire?: Defaire }>>({});
  const noter = (r: Recommendation, texte: string, defaire?: Defaire) => setFaits((f) => ({ ...f, [r.titre_vf]: { texte, defaire } }));
  const oublier = (r: Recommendation) =>
    setFaits((f) => {
      const { [r.titre_vf]: _, ...reste } = f;
      return reste;
    });

  useEffect(() => {
    api<Recommendation[]>("/api/rappels").then(setRecos, () => {});
  }, []);
  if (!recos.length) return null;

  const pasEncore = (r: Recommendation) => {
    noter(r, "D'accord, je ne te le redemande plus.", () => api("/api/rappels", { method: "DELETE", body: JSON.stringify(r) }));
    api("/api/rappels", { method: "POST", body: JSON.stringify(r) }).catch(() => {});
  };

  return (
    <div className="card">
      <strong>Tu as regardé l&apos;une de mes recos ?</strong>
      <p className="muted" style={{ marginTop: 4 }}>Ton avis affine les prochaines.</p>
      {recos.map((r) => (
        <div key={r.titre_vf} style={{ borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 8 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {r.poster && <img src={r.poster} alt="" style={{ width: 40, borderRadius: 4 }} />}
            <div style={{ flex: 1 }}>
              <div>{r.titre_vf}</div>
              <div className="muted">{[r.annee, r.format].filter(Boolean).join(" · ")}</div>
            </div>
          </div>
          {faits[r.titre_vf] ? (
            <div style={{ marginTop: 6 }}>
              <Fait
                texte={faits[r.titre_vf].texte}
                defaire={faits[r.titre_vf].defaire}
                onDefait={() => {
                  oublier(r);
                  setOuvert(null);
                }}
              />
            </div>
          ) : ouvert === r.titre_vf ? (
            <AvisRapide r={r} onFini={(t, d) => noter(r, t, d)} />
          ) : (
            <div className="actions">
              <button className="ghost" onClick={() => setOuvert(r.titre_vf)}>
                Oui, je l&apos;ai vu
              </button>
              <button className="ghost" onClick={() => pasEncore(r)}>
                Pas encore
              </button>
            </div>
          )}
        </div>
      ))}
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
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [filtre, setFiltre] = useState(true);
  const [cats, setCats] = useState<Categorie[]>(["film", "serie", "livre"]);
  const ecrans = cats.includes("film") || cats.includes("serie");

  useEffect(() => {
    setFiltre(lireFiltre());
    api<Profile>("/api/profile").then(
      (p) => {
        setMine(p.plateformes ?? []);
        setAConfigurer(!prefsRemplies(p.prefs));
        setCats(categoriesActives(p.prefs));
      },
      () => {},
    );
    api<QuotaInfo>("/api/quota").then(setQuota, () => {});
  }, []);

  function toggle(chip: string) {
    setEnvie((e) => (e.includes(chip) ? e.replace(new RegExp(`\\s*·?\\s*${chip}`), "").trim() : e ? `${e} · ${chip}` : chip));
  }

  async function submit() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await api<RecommendResult>("/api/recommend", { method: "POST", body: JSON.stringify({ envie, plateformes_seules: ecrans && filtre && mine.length > 0 }) });
      setResult(r);
      if (r.quota) setQuota(r.quota);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <h1>Qu&apos;est-ce qui te ferait envie ?</h1>
      <p className="sub">Dis-moi ton envie du moment en quelques mots, ou touche les raccourcis. Un « comme X mais avec Y, sans Z » marche aussi.</p>
      <Rappels />
      {aConfigurer && (
        <div className="card">
          ✨ Pour des recos qui te ressemblent, commence par <a href="/bienvenue">le jeu des affiches</a> (2 minutes, pas de formulaire).
        </div>
      )}
      <textarea
        value={envie}
        onChange={(e) => setEnvie(e.target.value)}
        placeholder="Ex. : un film ce soir, épique, avec des personnages qui construisent un empire, pas trop long"
      />
      <div style={{ margin: "10px 0 14px" }}>
        {RACCOURCIS.map(({ groupe, items }) => {
          const visibles = items.filter((c) => !RACCOURCI_FAMILLE[c] || cats.includes(RACCOURCI_FAMILLE[c]));
          if (visibles.length < 2) return null;
          return (
            <div key={groupe} className="row" style={{ gap: 6, marginBottom: 6 }}>
              <span className="muted" style={{ width: 70 }}>{groupe}</span>
              {visibles.map((c) => (
                <button key={c} className={`chip ${envie.includes(c) ? "on" : ""}`} onClick={() => toggle(c)}>
                  {c}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      {!ecrans ? null : mine.length > 0 ? (
        <label className="row" style={{ color: "var(--text)", margin: "0 0 12px" }}>
          <input
            type="checkbox"
            style={{ width: "auto" }}
            checked={filtre}
            onChange={(e) => {
              setFiltre(e.target.checked);
              ecrireFiltre(e.target.checked);
            }}
          />
          📺 Films et séries seulement sur mes plateformes ({mine.join(", ")})
        </label>
      ) : (
        <p className="muted" style={{ margin: "0 0 12px" }}>
          📺 Indique tes plateformes dans ton <a href="/profil">profil</a> pour ne voir que ce que tu peux regarder.
        </p>
      )}
      <button onClick={submit} disabled={loading || !envie.trim()} style={{ width: "100%" }}>
        {loading ? (<><span className="spinner" />Le conseiller réfléchit…</>) : "Trouve-moi quelque chose"}
      </button>
      {!loading && <QuotaLigne q={quota} />}
      {loading && <p className="muted" style={{ textAlign: "center" }}>Ça prend souvent 20 à 40 secondes.</p>}
      {error && <p className="error">{error}</p>}

      {result && (
        <>
          {result.mot_du_conseiller && <p style={{ marginTop: 20 }}>{result.mot_du_conseiller}</p>}
          {result.recommandations.map((r) => (
            <RecoCard key={r.slot + r.titre_vf} r={r} mine={mine} />
          ))}
          {result.recommandations.length < 3 && result.filtre_plateformes && (
            <div className="card muted">
              Moins de 3 recos : le filtre plateformes a écarté des œuvres absentes de tes abonnements. Décoche-le pour en voir plus.
            </div>
          )}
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
            <ModeBadge mode={result.mode} />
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
