"use client";

// Le jeu de goûts : tri d'affiches (avec note facultative en étoiles) et duels « Tu préfères… ? ».
// Utilisé par l'accueil des nouveaux comptes (/bienvenue) et par « Affiner mes goûts » (/duels).
import { useCallback, useEffect, useState } from "react";

export interface Oeuvre {
  titre: string;
  titre_vo: string;
  annee: number | null;
  media: "movie" | "tv" | null;
  categorie: "film" | "serie" | "livre";
  type?: string | null;
  poster: string | null;
}
export type Prochain =
  | { type: "tri"; id: number; axe: string; oeuvre: Oeuvre }
  | { type: "duel"; id: number; axe: string; a: Oeuvre; b: Oeuvre }
  | null;
export interface Etat {
  repondus: number;
  palier: number;
  prochainPalier: number;
  duelsPossibles: boolean;
  peutCorriger?: boolean;
  tri: number;
  duels: number;
  prochain: Prochain;
  resume?: string | null;
}
export type Mode = "tri" | "duels" | "melange";

/** Ce qu'on envoie pour répondre : une réponse de tri, des étoiles (1 à 5) ou un choix de duel. */
export type Reponse = { reponse: string } | { etoiles: number } | { choix: string };

async function appel(mode: Mode, init?: RequestInit): Promise<Etat> {
  const res = await fetch(`/api/duels?mode=${mode}`, { ...init, headers: { "content-type": "application/json" } });
  if (res.status === 401) window.location.href = "/login";
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Erreur");
  return data;
}

/** Charge la prochaine question, envoie les réponses, corrige, lance la synthèse. */
export function useJeu(mode: Mode | null) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [occupe, setOccupe] = useState(true);
  const [erreur, setErreur] = useState("");
  const [resume, setResume] = useState("");

  const charger = useCallback(async (m: Mode, init?: RequestInit) => {
    setOccupe(true);
    setErreur("");
    try {
      const e = await appel(m, init);
      setEtat(e);
      if (e.resume) setResume(e.resume);
      return e;
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur");
      return null;
    } finally {
      setOccupe(false);
    }
  }, []);

  useEffect(() => {
    if (!mode) return;
    setEtat((e) => (e ? { ...e, prochain: null } : e));
    charger(mode);
  }, [mode, charger]);

  const post = (body: object) => (mode ? charger(mode, { method: "POST", body: JSON.stringify({ ...body, mode }) }) : Promise.resolve(null));
  const p = etat?.prochain ?? null;
  return {
    etat,
    occupe,
    erreur,
    resume,
    prochain: p,
    recharger: () => mode && charger(mode),
    repondre: (r: Reponse) => (p ? post(p.type === "tri" ? { type: "tri", id: p.id, ...r } : { type: "duel", id: p.id, ...r }) : null),
    corriger: () => post({ type: "corriger" }),
    synthese: () => post({ type: "synthese" }),
  };
}

const nature = (o: Oeuvre) => [o.categorie === "film" ? "Film" : o.categorie === "serie" ? "Série" : "Livre", o.type].filter(Boolean).join(", ");

export function Affiche({ o, grand }: { o: Oeuvre; grand?: boolean }) {
  return o.poster ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={o.poster} alt="" style={{ width: "100%", maxWidth: grand ? 220 : undefined, aspectRatio: "2 / 3", objectFit: "cover", borderRadius: 10, display: "block", margin: grand ? "0 auto" : undefined }} />
  ) : (
    <div style={{ aspectRatio: "2 / 3", maxWidth: grand ? 220 : undefined, margin: grand ? "0 auto" : undefined, display: "grid", placeItems: "center", padding: 8, borderRadius: 10, border: "1px solid var(--line)", textAlign: "center" }}>
      {o.categorie === "livre" ? "📚" : "🎬"} {o.titre}
    </div>
  );
}

const GROS = { flex: "1 1 45%", padding: "14px 8px", fontSize: ".95rem" } as const;

/** Une ligne de 5 étoiles : un tap = la note. */
export function Etoiles({ onNote, disabled }: { onNote: (n: number) => void; disabled?: boolean }) {
  const [survol, setSurvol] = useState(0);
  return (
    <div style={{ display: "flex", justifyContent: "center", gap: 4 }} onMouseLeave={() => setSurvol(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          disabled={disabled}
          onClick={() => onNote(n)}
          onMouseEnter={() => setSurvol(n)}
          aria-label={`${n} étoile${n > 1 ? "s" : ""} sur 5`}
          style={{ background: "none", border: 0, padding: "4px 6px", fontSize: "2.1rem", lineHeight: 1, color: n <= survol ? "var(--accent)" : "var(--line)", cursor: "pointer" }}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export function Tri({ p, occupe, onRepondre }: { p: Extract<Prochain, { type: "tri" }>; occupe: boolean; onRepondre: (r: Reponse) => void }) {
  const [etape, setEtape] = useState<"" | "vu" | "partiel">("");
  const o = p.oeuvre;
  const lu = o.categorie === "livre";
  const rep = (reponse: string) => onRepondre({ reponse });
  return (
    <div className="card">
      <Affiche o={o} grand />
      <h2 style={{ textAlign: "center", marginBottom: 2, marginTop: 8 }}>{o.titre}</h2>
      <p className="muted" style={{ textAlign: "center", marginTop: 0 }}>
        {[nature(o), o.annee, o.titre_vo && o.titre_vo !== o.titre ? o.titre_vo : null].filter(Boolean).join(" · ")}
      </p>
      {etape === "" && (
        <div className="actions">
          <button style={GROS} disabled={occupe} onClick={() => setEtape("vu")}>
            ✅ {lu ? "Lu" : "Vu"}
          </button>
          <button style={GROS} disabled={occupe} onClick={() => setEtape("partiel")}>
            ⏸️ {lu ? "Lu en partie" : "Vu en partie"}
          </button>
          <button style={GROS} className="ghost" disabled={occupe} onClick={() => rep("tente")}>
            ✨ {lu ? "Pas lu" : "Pas vu"}, ça me tente
          </button>
          <button style={GROS} className="ghost" disabled={occupe} onClick={() => rep("bof")}>
            🙅 {lu ? "Pas lu" : "Pas vu"}, bof
          </button>
        </div>
      )}
      {etape === "vu" && (
        <>
          <p style={{ textAlign: "center", marginBottom: 4 }}>Ta note ?</p>
          <Etoiles disabled={occupe} onNote={(etoiles) => onRepondre({ etoiles })} />
          <p className="muted" style={{ textAlign: "center", marginBottom: 0 }}>
            Pas envie de noter ?
          </p>
          <div className="actions" style={{ justifyContent: "center" }}>
            <button className="ghost" disabled={occupe} onClick={() => rep("vu_aime")}>
              👍 Aimé
            </button>
            <button className="ghost" disabled={occupe} onClick={() => rep("vu_moyen")}>
              😐 Bof
            </button>
            <button className="ghost" disabled={occupe} onClick={() => rep("vu_pas_aime")}>
              👎 Pas aimé
            </button>
          </div>
        </>
      )}
      {etape === "partiel" && (
        <>
          <p style={{ textAlign: "center" }}>Tu en es où ?</p>
          <div className="actions">
            <button style={GROS} disabled={occupe} onClick={() => rep("reprendre")}>
              ▶️ À reprendre
            </button>
            <button style={GROS} className="ghost" disabled={occupe} onClick={() => rep("drop_decroche")}>
              💤 Drop : j&apos;ai décroché
            </button>
            <button style={GROS} className="ghost" disabled={occupe} onClick={() => rep("drop_pas_aime")}>
              👎 Drop : pas aimé
            </button>
          </div>
        </>
      )}
      {etape !== "" && (
        <button className="ghost" style={{ marginTop: 8 }} onClick={() => setEtape("")} disabled={occupe}>
          ← Retour
        </button>
      )}
    </div>
  );
}

export function Duel({ p, occupe, onRepondre }: { p: Extract<Prochain, { type: "duel" }>; occupe: boolean; onRepondre: (r: Reponse) => void }) {
  const carte = (o: Oeuvre, c: "a" | "b") => (
    <button
      onClick={() => onRepondre({ choix: c })}
      disabled={occupe}
      style={{ flex: 1, minWidth: 0, padding: 0, background: "none", border: "none", textAlign: "left", color: "inherit", cursor: "pointer" }}
      aria-label={`Je préfère ${o.titre}`}
    >
      <Affiche o={o} />
      <strong style={{ display: "block", marginTop: 6, fontSize: ".9rem", lineHeight: 1.2 }}>{o.titre}</strong>
      <span className="muted">{[nature(o), o.annee].filter(Boolean).join(" · ")}</span>
    </button>
  );
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>⚔️ Tu préfères… ?</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Deux œuvres que tu as aimées : laquelle compte le plus pour toi ?
      </p>
      <div style={{ display: "flex", gap: 12 }}>
        {carte(p.a, "a")}
        {carte(p.b, "b")}
      </div>
      <div className="actions">
        <button className="ghost" disabled={occupe} onClick={() => onRepondre({ choix: "deux" })}>
          Impossible de choisir
        </button>
      </div>
    </div>
  );
}

/** La question en cours (tri ou duel), ou un message d'attente. */
export function Question({ jeu, mode }: { jeu: ReturnType<typeof useJeu>; mode: Mode | null }) {
  const { prochain: p, occupe, etat } = jeu;
  return (
    <>
      {jeu.erreur && <p className="error">{jeu.erreur}</p>}
      {p?.type === "tri" && <Tri key={p.id} p={p} occupe={occupe} onRepondre={jeu.repondre} />}
      {p?.type === "duel" && <Duel key={`d${p.id}`} p={p} occupe={occupe} onRepondre={jeu.repondre} />}
      {etat?.peutCorriger && (
        <div className="actions" style={{ marginTop: 0, justifyContent: "center" }}>
          <button className="ghost" disabled={occupe} onClick={jeu.corriger}>
            ↩️ Corriger mon choix précédent
          </button>
        </div>
      )}
      {!p && occupe && <p className="muted">Je prépare les affiches (une vingtaine de secondes la première fois)…</p>}
      {!p && !occupe && mode === "duels" && !etat?.duelsPossibles && (
        <div className="card">Il faut au moins 4 œuvres vues et aimées pour les duels : fais un peu de tri rapide d&apos;abord.</div>
      )}
      {!p && !occupe && etat && !(mode === "duels" && !etat.duelsPossibles) && (
        <div className="actions">
          <button onClick={jeu.recharger}>Réessayer</button>
        </div>
      )}
    </>
  );
}
