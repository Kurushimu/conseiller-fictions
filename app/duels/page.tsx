"use client";

import { useCallback, useEffect, useState } from "react";
import Nettoyage from "@/components/Nettoyage";

interface Oeuvre {
  titre: string;
  titre_vo: string;
  annee: number | null;
  media: "movie" | "tv" | null;
  categorie: "film" | "serie" | "livre";
  poster: string | null;
}
type Prochain =
  | { type: "tri"; id: number; axe: string; oeuvre: Oeuvre }
  | { type: "duel"; id: number; axe: string; a: Oeuvre; b: Oeuvre }
  | null;
interface Etat {
  repondus: number;
  objectif: number;
  tri: number;
  duels: number;
  prochain: Prochain;
  resume?: string | null;
}

async function appel(init?: RequestInit): Promise<Etat> {
  const res = await fetch("/api/duels", { ...init, headers: { "content-type": "application/json" } });
  if (res.status === 401) window.location.href = "/login";
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Erreur");
  return data;
}

const nature = (o: Oeuvre) => (o.categorie === "film" ? "Film" : o.categorie === "serie" ? "Série" : "Livre");

function Affiche({ o, grand }: { o: Oeuvre; grand?: boolean }) {
  return o.poster ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={o.poster} alt="" style={{ width: "100%", maxWidth: grand ? 240 : undefined, aspectRatio: "2 / 3", objectFit: "cover", borderRadius: 10, display: "block", margin: grand ? "0 auto" : undefined }} />
  ) : (
    <div style={{ aspectRatio: "2 / 3", maxWidth: grand ? 240 : undefined, margin: grand ? "0 auto" : undefined, display: "grid", placeItems: "center", padding: 8, borderRadius: 10, border: "1px solid var(--line)", textAlign: "center" }}>
      {o.categorie === "livre" ? "📚" : "🎬"} {o.titre}
    </div>
  );
}

const GROS = { flex: "1 1 45%", padding: "14px 8px", fontSize: ".95rem" } as const;

function Tri({ p, occupe, onRepondre }: { p: Extract<Prochain, { type: "tri" }>; occupe: boolean; onRepondre: (r: string) => void }) {
  const [etape, setEtape] = useState<"" | "vu" | "partiel">("");
  const o = p.oeuvre;
  return (
    <div className="card">
      <Affiche o={o} grand />
      <h2 style={{ textAlign: "center", marginBottom: 2 }}>{o.titre}</h2>
      <p className="muted" style={{ textAlign: "center", marginTop: 0 }}>
        {[nature(o), o.annee, o.titre_vo && o.titre_vo !== o.titre ? o.titre_vo : null].filter(Boolean).join(" · ")}
      </p>
      {etape === "" && (
        <div className="actions">
          <button style={GROS} disabled={occupe} onClick={() => setEtape("vu")}>
            ✅ Vu
          </button>
          <button style={GROS} disabled={occupe} onClick={() => setEtape("partiel")}>
            ⏸️ Vu en partie
          </button>
          <button style={GROS} className="ghost" disabled={occupe} onClick={() => onRepondre("tente")}>
            ✨ Pas vu, ça me tente
          </button>
          <button style={GROS} className="ghost" disabled={occupe} onClick={() => onRepondre("bof")}>
            🙅 Pas vu, bof
          </button>
        </div>
      )}
      {etape === "vu" && (
        <>
          <p style={{ textAlign: "center" }}>Tu as aimé ?</p>
          <div className="actions">
            <button style={GROS} disabled={occupe} onClick={() => onRepondre("vu_aime")}>
              👍 Oui
            </button>
            <button style={GROS} className="ghost" disabled={occupe} onClick={() => onRepondre("vu_moyen")}>
              😐 Bof
            </button>
            <button style={GROS} className="ghost" disabled={occupe} onClick={() => onRepondre("vu_pas_aime")}>
              👎 Non
            </button>
          </div>
        </>
      )}
      {etape === "partiel" && (
        <>
          <p style={{ textAlign: "center" }}>Tu en es où ?</p>
          <div className="actions">
            <button style={GROS} disabled={occupe} onClick={() => onRepondre("reprendre")}>
              ▶️ À reprendre
            </button>
            <button style={GROS} className="ghost" disabled={occupe} onClick={() => onRepondre("drop_decroche")}>
              💤 Drop : j&apos;ai décroché
            </button>
            <button style={GROS} className="ghost" disabled={occupe} onClick={() => onRepondre("drop_pas_aime")}>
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
      <p className="muted" style={{ textAlign: "center" }}>
        {p.axe}
      </p>
    </div>
  );
}

function Duel({ p, occupe, onRepondre }: { p: Extract<Prochain, { type: "duel" }>; occupe: boolean; onRepondre: (c: string) => void }) {
  const carte = (o: Oeuvre, c: "a" | "b") => (
    <button
      onClick={() => onRepondre(c)}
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
        Deux œuvres que tu as aimées : laquelle compte le plus pour toi ? ({p.axe})
      </p>
      <div style={{ display: "flex", gap: 12 }}>
        {carte(p.a, "a")}
        {carte(p.b, "b")}
      </div>
      <div className="actions">
        <button className="ghost" disabled={occupe} onClick={() => onRepondre("deux")}>
          Impossible de choisir
        </button>
      </div>
    </div>
  );
}

export default function Affiner() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [occupe, setOccupe] = useState(true);
  const [erreur, setErreur] = useState("");
  const [resume, setResume] = useState("");

  const charger = useCallback(async (init?: RequestInit) => {
    setOccupe(true);
    setErreur("");
    try {
      const e = await appel(init);
      setEtat(e);
      if (e.resume) setResume(e.resume);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur");
    } finally {
      setOccupe(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const p = etat?.prochain ?? null;
  const repondre = (valeur: string) =>
    p &&
    charger({
      method: "POST",
      body: JSON.stringify(p.type === "tri" ? { type: "tri", id: p.id, reponse: valeur } : { type: "duel", id: p.id, choix: valeur }),
    });
  const n = etat?.repondus ?? 0;
  const obj = etat?.objectif ?? 50;

  return (
    <>
      <h1>Affiner mes goûts</h1>
      <p className="sub">
        Une affiche à la fois : dis si tu l&apos;as vue et ce que tu en as pensé. De temps en temps, un duel entre deux œuvres que tu as
        aimées. Tout va dans ton journal ; tu peux t&apos;arrêter quand tu veux.
      </p>

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".85rem" }}>
          <span>
            {Math.min(n, obj)} / {obj} réponses
          </span>
          <span className="muted">
            {etat?.tri ?? 0} triées · {etat?.duels ?? 0} duels
          </span>
        </div>
        <div style={{ height: 6, borderRadius: 3, background: "var(--line)", marginTop: 6, overflow: "hidden" }}>
          <div style={{ width: `${Math.min(100, (n / obj) * 100)}%`, height: "100%", background: "var(--accent)" }} />
        </div>
      </div>

      {resume && (
        <div className="card">
          <h2>Ton profil est à jour</h2>
          <p>{resume}</p>
          <p className="muted">
            Tes œuvres préférées, classées, sont dans « Tes œuvres de référence » et les sous-genres sont cochés dans{" "}
            <a href="/profil">ton profil</a>.
          </p>
        </div>
      )}

      <Nettoyage />

      {erreur && <p className="error">{erreur}</p>}

      {p?.type === "tri" && <Tri key={p.id} p={p} occupe={occupe} onRepondre={repondre} />}
      {p?.type === "duel" && <Duel key={`d${p.id}`} p={p} occupe={occupe} onRepondre={repondre} />}
      {!p && occupe && <p className="muted">Je prépare tes affiches (une vingtaine de secondes la première fois)…</p>}

      {n >= 10 && !resume && (
        <div className="actions">
          <button className="ghost" disabled={occupe} onClick={() => charger({ method: "POST", body: JSON.stringify({ type: "synthese" }) })}>
            {n >= obj ? "Remettre mon profil à jour" : "M'arrêter là et mettre à jour mon profil"}
          </button>
        </div>
      )}
    </>
  );
}
