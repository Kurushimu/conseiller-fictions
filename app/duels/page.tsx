"use client";

import { useCallback, useEffect, useState } from "react";
import Nettoyage from "@/components/Nettoyage";
import { api } from "@/lib/client";
import { CATEGORIES, clesPermises } from "@/lib/prefs";
import type { Profile } from "@/lib/types";

interface Oeuvre {
  titre: string;
  titre_vo: string;
  annee: number | null;
  media: "movie" | "tv" | null;
  categorie: "film" | "serie" | "livre";
  type?: string | null;
  poster: string | null;
}
type Prochain =
  | { type: "tri"; id: number; axe: string; oeuvre: Oeuvre }
  | { type: "duel"; id: number; axe: string; a: Oeuvre; b: Oeuvre }
  | null;
interface Etat {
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

async function appel(mode: string, focus: string[], init?: RequestInit): Promise<Etat> {
  const body = init?.body ? JSON.stringify({ ...JSON.parse(String(init.body)), focus }) : undefined;
  const q = new URLSearchParams({ mode, focus: focus.join(",") });
  const res = await fetch(`/api/duels?${q}`, { ...init, body, headers: { "content-type": "application/json" } });
  if (res.status === 401) window.location.href = "/login";
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Erreur");
  return data;
}

const nature = (o: Oeuvre) => [o.categorie === "film" ? "Film" : o.categorie === "serie" ? "Série" : "Livre", o.type].filter(Boolean).join(", ");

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
  const lu = o.categorie === "livre";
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
            ✅ {lu ? "Lu" : "Vu"}
          </button>
          <button style={GROS} disabled={occupe} onClick={() => setEtape("partiel")}>
            ⏸️ {lu ? "Lu en partie" : "Vu en partie"}
          </button>
          <button style={GROS} className="ghost" disabled={occupe} onClick={() => onRepondre("tente")}>
            ✨ {lu ? "Pas lu" : "Pas vu"}, ça me tente
          </button>
          <button style={GROS} className="ghost" disabled={occupe} onClick={() => onRepondre("bof")}>
            🙅 {lu ? "Pas lu" : "Pas vu"}, bof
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

type Mode = "tri" | "duels" | "melange";
const MODES: { mode: Mode; label: string }[] = [
  { mode: "tri", label: "⚡ Tri rapide" },
  { mode: "duels", label: "⚔️ Duels" },
  { mode: "melange", label: "🔀 Mélange" },
];

export default function Affiner() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [occupe, setOccupe] = useState(true);
  const [erreur, setErreur] = useState("");
  const [resume, setResume] = useState("");
  const [mode, setMode] = useState<Mode | null>(null);
  // Filtre temporaire (cette session seulement) : ne touche pas au profil.
  const [permis, setPermis] = useState<string[]>([]);
  const [focus, setFocus] = useState<string[]>([]);

  const charger = useCallback(async (m: Mode, f: string[], init?: RequestInit) => {
    setOccupe(true);
    setErreur("");
    try {
      const e = await appel(m, f, init);
      setEtat(e);
      if (e.resume) setResume(e.resume);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur");
    } finally {
      setOccupe(false);
    }
  }, []);

  useEffect(() => {
    const m = (localStorage.getItem("affiner-mode") as Mode | null) ?? "tri";
    const f = (sessionStorage.getItem("affiner-focus") ?? "").split(",").filter(Boolean);
    setMode(m);
    setFocus(f);
    charger(m, f);
    api<Profile>("/api/profile").then((p) => setPermis(clesPermises(p.prefs)), () => {});
  }, [charger]);

  const basculeFocus = (k: string) => {
    const f = focus.includes(k) ? focus.filter((x) => x !== k) : [...focus, k];
    setFocus(f);
    sessionStorage.setItem("affiner-focus", f.join(","));
    setEtat((e) => (e ? { ...e, prochain: null } : e));
    if (mode) charger(mode, f);
  };

  const choisirMode = (m: Mode) => {
    setMode(m);
    localStorage.setItem("affiner-mode", m);
    setEtat((e) => (e ? { ...e, prochain: null } : e));
    charger(m, focus);
  };

  const p = etat?.prochain ?? null;
  const repondre = (valeur: string) =>
    p &&
    mode &&
    charger(mode, focus, {
      method: "POST",
      body: JSON.stringify(p.type === "tri" ? { type: "tri", id: p.id, reponse: valeur, mode } : { type: "duel", id: p.id, choix: valeur, mode }),
    });
  const n = etat?.repondus ?? 0;
  const palier = etat?.palier ?? 25;
  const cible = etat?.prochainPalier ?? palier;
  const fait = n - (cible - palier);

  return (
    <>
      <a href="/profil" className="muted" style={{ textDecoration: "none" }}>
        ← Retour au profil
      </a>
      <h1>Affiner mes goûts</h1>
      <p className="sub">
        Tri rapide : une affiche à la fois, aussi longtemps que tu veux. Duels : entre deux œuvres que tu as aimées. Tout va dans ton
        journal, et ton profil se met à jour toutes les {palier} réponses.
      </p>

      <div className="chips">
        {MODES.map((x) => (
          <button key={x.mode} className={`chip ${mode === x.mode ? "on" : ""}`} onClick={() => choisirMode(x.mode)} disabled={occupe && mode === x.mode}>
            {x.label}
          </button>
        ))}
      </div>

      {permis.length > 1 && (
        <details className="card" open={focus.length > 0}>
          <summary>🎯 Juste pour cette session : {focus.length ? `${focus.length} filtre${focus.length > 1 ? "s" : ""}` : "tout ce que ton profil permet"}</summary>
          <p className="muted">Restreins le tri et les duels le temps de la session. Ton profil ne change pas.</p>
          {CATEGORIES.filter((c) => permis.some((k) => k.startsWith(`${c.cat}:`))).map((c) => (
            <div key={c.cat}>
              <label>
                {c.emoji} {c.label.split(",")[0]}
              </label>
              <div className="chips">
                {permis
                  .filter((k) => k.startsWith(`${c.cat}:`))
                  .map((k) => (
                    <button key={k} className={`chip ${focus.includes(k) ? "on" : ""}`} onClick={() => basculeFocus(k)} disabled={occupe}>
                      {k.slice(c.cat.length + 1)}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </details>
      )}

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".85rem" }}>
          <span>
            {n} réponse{n > 1 ? "s" : ""} · profil mis à jour à {cible}
          </span>
          <span className="muted">
            {etat?.tri ?? 0} triées · {etat?.duels ?? 0} duels
          </span>
        </div>
        <div style={{ height: 6, borderRadius: 3, background: "var(--line)", marginTop: 6, overflow: "hidden" }}>
          <div style={{ width: `${(fait / palier) * 100}%`, height: "100%", background: "var(--accent)" }} />
        </div>
      </div>

      {resume && (
        <div className="card">
          <h2>Ton profil est à jour</h2>
          <p>{resume}</p>
          <p className="muted">
            Tes œuvres préférées, classées, sont dans « Tes œuvres de référence » et les sous-genres sont cochés dans{" "}
            <a href="/profil">ton profil</a>. Tu peux continuer : prochaine mise à jour à {cible} réponses.
          </p>
        </div>
      )}

      <Nettoyage />

      {erreur && <p className="error">{erreur}</p>}

      {p?.type === "tri" && <Tri key={p.id} p={p} occupe={occupe} onRepondre={repondre} />}
      {p?.type === "duel" && <Duel key={`d${p.id}`} p={p} occupe={occupe} onRepondre={repondre} />}
      {etat?.peutCorriger && (
        <div className="actions" style={{ marginTop: 0, justifyContent: "center" }}>
          <button className="ghost" disabled={occupe || !mode} onClick={() => mode && charger(mode, focus, { method: "POST", body: JSON.stringify({ type: "corriger", mode }) })}>
            ↩️ Corriger mon choix précédent
          </button>
        </div>
      )}
      {!p && occupe && <p className="muted">Je prépare la suite (une vingtaine de secondes la première fois)…</p>}
      {!p && !occupe && mode === "duels" && !etat?.duelsPossibles && (
        <div className="card">Il faut au moins 4 œuvres vues et aimées pour les duels : fais un peu de tri rapide d&apos;abord.</div>
      )}
      {!p && !occupe && etat && !(mode === "duels" && !etat.duelsPossibles) && (
        <div className="actions">
          <button onClick={() => mode && charger(mode, focus)}>Réessayer</button>
        </div>
      )}

      {n >= 10 && !resume && (
        <div className="actions">
          <button className="ghost" disabled={occupe || !mode} onClick={() => mode && charger(mode, focus, { method: "POST", body: JSON.stringify({ type: "synthese", mode }) })}>
            Mettre mon profil à jour maintenant
          </button>
        </div>
      )}
    </>
  );
}