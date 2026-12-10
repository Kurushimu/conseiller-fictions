"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { isMine } from "@/lib/platforms";
import { RAISONS_REFUS, type Provider, type RaisonRefus, type Recommendation } from "@/lib/types";
import { SLOT_LABEL } from "@/lib/ui";

/** « claude-sonnet-5-5 » → « Sonnet 5.5 » (l'identifiant brut est dans les logs du serveur). */
export function nomModele(ids: string[]): string {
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

export function categorieOf(r: Recommendation): "film" | "serie" | "livre" {
  if (r.tmdb_media === "movie") return "film";
  if (r.tmdb_media === "tv") return "serie";
  const f = r.format.toLowerCase();
  if (f.includes("film")) return "film";
  if (f.includes("série") || f.includes("serie")) return "serie";
  return "livre";
}

/** « Je l'ai vu » : 👍 / 😐 / 👎, une note si tu veux, une phrase si tu veux. */
/** Une action déjà faite, avec de quoi la défaire (bouton « Annuler »). */
export type Defaire = () => Promise<unknown>;

/** Texte de confirmation + bouton « ↩️ Annuler » pour revenir sur le choix. */
export function Fait({ texte, defaire, onDefait }: { texte: string; defaire?: Defaire | null; onDefait: () => void }) {
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  return (
    <span className="row" style={{ gap: 8 }}>
      <span className="muted">{texte}</span>
      {defaire && (
        <button
          className="ghost"
          style={{ padding: "4px 10px", fontSize: ".8rem" }}
          disabled={envoi}
          onClick={async () => {
            setEnvoi(true);
            try {
              await defaire();
              onDefait();
            } catch (e) {
              setErreur(e instanceof Error ? e.message : "Erreur");
              setEnvoi(false);
            }
          }}
        >
          ↩️ Annuler
        </button>
      )}
      {erreur && <span className="error">{erreur}</span>}
    </span>
  );
}

export function AvisRapide({ r, onFini }: { r: Recommendation; onFini: (texte: string, defaire?: Defaire) => void }) {
  const cat = categorieOf(r);
  const [avis, setAvis] = useState<"aime" | "moyen" | "pas_aime" | null>(null);
  const [etoiles, setEtoiles] = useState(0); // 0 = pas de note
  const [phrase, setPhrase] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  async function envoyer() {
    if (!avis) return;
    setEnvoi(true);
    setErreur("");
    // Note facultative en étoiles (un tap), rangée sur 10 dans le journal.
    const n = etoiles ? etoiles * 2 : null;
    try {
      const res = await api<{ annulation: unknown; cle: string }>("/api/avis", {
        method: "POST",
        body: JSON.stringify({
          reco: { titre_vf: r.titre_vf, annee: r.annee, tmdb_id: r.tmdb_id, tmdb_media: r.tmdb_media },
          categorie: cat,
          avis,
          note: n,
          phrase,
        }),
      });
      onFini(
        `Noté dans ton journal ${avis === "aime" ? "👍" : avis === "moyen" ? "😐" : "👎"}${etoiles ? ` · ${"★".repeat(etoiles)}` : ""}`,
        () => api("/api/journal/annuler", { method: "POST", body: JSON.stringify({ annulation: res.annulation, suivi: res.cle }) }),
      );
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur");
      setEnvoi(false);
    }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <div className="chips">
        {(
          [
            ["aime", "👍 J'ai aimé"],
            ["moyen", "😐 Bof"],
            ["pas_aime", "👎 Pas aimé"],
          ] as const
        ).map(([v, label]) => (
          <button key={v} className={`chip ${avis === v ? "on" : ""}`} onClick={() => setAvis(v)}>
            {label}
          </button>
        ))}
      </div>
      {avis && (
        <>
          <div className="row" style={{ gap: 2 }}>
            <span className="muted" style={{ marginRight: 6 }}>Note (facultatif)</span>
            {[1, 2, 3, 4, 5].map((k) => (
              <button
                key={k}
                onClick={() => setEtoiles(etoiles === k ? 0 : k)}
                aria-label={`${k} étoile${k > 1 ? "s" : ""} sur 5`}
                style={{ background: "none", border: 0, padding: "2px 4px", fontSize: "1.6rem", lineHeight: 1, color: k <= etoiles ? "var(--accent)" : "var(--line)" }}
              >
                ★
              </button>
            ))}
          </div>
          <input
            value={phrase}
            onChange={(e) => setPhrase(e.target.value)}
            placeholder="En une phrase (facultatif) : « trop lent », « fin géniale »…"
            style={{ width: "100%", marginTop: 6 }}
          />
          <div className="actions">
            <button onClick={envoyer} disabled={envoi}>
              {envoi ? "…" : "Enregistrer"}
            </button>
          </div>
        </>
      )}
      {erreur && <p className="error">{erreur}</p>}
    </div>
  );
}

/** « Pas pour moi » : une raison (et une phrase si on veut), pour que Flair apprenne des refus. */
function Refuser({ r, onDejaVu, onFini }: { r: Recommendation; onDejaVu: () => void; onFini: (texte: string, defaire: Defaire) => void }) {
  const [raison, setRaison] = useState<RaisonRefus | null>(null);
  const [phrase, setPhrase] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const cat = categorieOf(r);

  async function envoyer(choix: RaisonRefus, texte: string) {
    setEnvoi(true);
    setErreur("");
    try {
      const { cle } = await api<{ cle: string }>("/api/refus", {
        method: "POST",
        body: JSON.stringify({
          reco: { titre_vf: r.titre_vf, tmdb_id: r.tmdb_id, tmdb_media: r.tmdb_media, sous_genres: r.sous_genres },
          categorie: cat,
          raison: choix,
          phrase: texte,
        }),
      });
      onFini(`Écarté : ${RAISONS_REFUS[choix].toLowerCase()}. Flair s'en souviendra.`, () =>
        api("/api/refus", { method: "DELETE", body: JSON.stringify({ cle }) }),
      );
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur");
      setEnvoi(false);
    }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <div className="chips">
        <button className="chip" onClick={onDejaVu}>
          Déjà {cat === "livre" ? "lu" : "vu"}
        </button>
        {(Object.keys(RAISONS_REFUS) as RaisonRefus[]).map((k) => (
          <button
            key={k}
            className={`chip ${raison === k ? "on" : ""}`}
            disabled={envoi}
            // Une raison suffit : on enregistre tout de suite, sauf « Autre » qui demande une phrase.
            onClick={() => (k === "autre" ? setRaison(k) : envoyer(k, ""))}
          >
            {RAISONS_REFUS[k]}
          </button>
        ))}
      </div>
      {raison === "autre" && (
        <>
          <input value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="En une phrase : pourquoi pas celle-là ?" style={{ width: "100%" }} autoFocus />
          <div className="actions">
            <button onClick={() => envoyer("autre", phrase)} disabled={envoi || !phrase.trim()}>
              {envoi ? "…" : "Écarter"}
            </button>
          </div>
        </>
      )}
      {erreur && <p className="error">{erreur}</p>}
    </div>
  );
}

export function RecoCard({ r, mine }: { r: Recommendation; mine: string[] }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [defaire, setDefaire] = useState<Defaire | null>(null);
  const [avisOuvert, setAvisOuvert] = useState(false);
  const [refusOuvert, setRefusOuvert] = useState(false);
  const fini = (texte: string, d?: Defaire) => {
    setSaved(texte);
    setDefaire(() => d ?? null);
    setAvisOuvert(false);
    setRefusOuvert(false);
  };
  const cat = categorieOf(r);

  async function addToJournal(statut: string, cadeau = false) {
    const res = await api<{ id: number }>("/api/journal", {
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
        cadeau,
      }),
    }).catch(() => null);
    if (!res) return fini("Erreur d'enregistrement");
    fini(cadeau ? "🎁 Ajouté à ta liste d'envies" : `Ajouté au journal : ${statut}`, () => api(`/api/journal/${res.id}`, { method: "DELETE" }));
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
          {r.auteurs && r.auteurs.length > 0 && <div className="meta">de {r.auteurs.join(", ")}</div>}
          <div className="meta">{[r.annee, r.format, r.duree].filter(Boolean).join(" · ")}</div>
          {r.pages ? <div className="meta">≈ {r.pages} pages (tome 1 ou volume unique)</div> : null}
          <div className="tags">
            {r.sous_genres.map((g) => (
              <span key={g} className="tag">
                {g}
              </span>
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
              Disponibilités en Belgique : JustWatch
              {d.lien && (
                <>
                  {" "}
                  ·{" "}
                  <a href={d.lien} target="_blank" rel="noreferrer">
                    détails
                  </a>
                </>
              )}
            </div>
          </>
        ) : (
          <div>
            <span className="muted">Où le trouver : </span>
            {r.ou_le_trouver}
            {rien && <div className="attrib">Aucune offre trouvée en Belgique sur TMDB pour l&apos;instant.</div>}
            {r.fiche && (
              <div className="attrib">
                Fiche et couverture :{" "}
                <a href={r.fiche} target="_blank" rel="noreferrer">
                  Open Library
                </a>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="actions">
        {saved ? (
          <Fait texte={saved} defaire={defaire} onDefait={() => fini("")} />
        ) : (
          <>
            <button className="ghost" onClick={() => addToJournal("À voir / lire")}>
              + Ma liste
            </button>
            <button className="ghost" onClick={() => { setAvisOuvert(!avisOuvert); setRefusOuvert(false); }}>
              Je l&apos;ai {cat === "livre" ? "lu" : "vu"}
            </button>
            <button className="ghost" onClick={() => addToJournal("À voir / lire", true)} title="Ajouter à ma liste d'envies (idées cadeaux)">
              🎁
            </button>
            <button className="ghost" onClick={() => { setRefusOuvert(!refusOuvert); setAvisOuvert(false); }}>
              👎 Pas pour moi
            </button>
          </>
        )}
      </div>
      {refusOuvert && !saved && (
        <Refuser
          r={r}
          onDejaVu={() => {
            setRefusOuvert(false);
            setAvisOuvert(true);
          }}
          onFini={fini}
        />
      )}
      {avisOuvert && !saved && (
        <AvisRapide r={r} onFini={fini} />
      )}
    </div>
  );
}

export type QuotaInfo = { quota: number; restantes: number; illimite: boolean; periode: "month" | "day" | "total" };

const PERIODE: Record<QuotaInfo["periode"], string> = { month: "ce mois-ci", day: "aujourd'hui", total: "" };

/** « ✨ 2/3 recos premium restantes » ou « 🌱 Mode éco ». */
export function QuotaLigne({ q }: { q: QuotaInfo | null }) {
  if (!q || q.illimite) return null;
  return q.restantes > 0 ? (
    <p className="muted" style={{ textAlign: "center" }}>
      ✨ {q.restantes}/{q.quota} reco{q.quota > 1 ? "s" : ""} premium (Sonnet) restante{q.restantes > 1 ? "s" : ""} {PERIODE[q.periode]}, ensuite mode
      éco (Haiku).
    </p>
  ) : (
    <p className="muted" style={{ textAlign: "center" }}>
      🌱 <strong>Mode éco</strong> : tes {q.quota} recos premium {PERIODE[q.periode]} sont utilisées, le conseiller passe sur Haiku (plus
      rapide, un peu moins fin).
    </p>
  );
}

export function ModeBadge({ mode }: { mode?: "premium" | "eco" }) {
  if (!mode) return null;
  return (
    <span className="tag" style={{ marginLeft: 6 }}>
      {mode === "eco" ? "🌱 Mode éco" : "✨ Premium"}
    </span>
  );
}
