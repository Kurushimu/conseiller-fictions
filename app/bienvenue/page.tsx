"use client";

// Accueil d'un nouveau compte : formats en un écran, puis le jeu de goûts (tri d'affiches + duels).
// Pas de formulaire : les sous-genres et les références sont déduits des réponses.
import { useEffect, useRef, useState } from "react";
import { Formats, Plateformes } from "@/components/Formats";
import { Question, useJeu } from "@/components/JeuGouts";
import { api } from "@/lib/client";
import { categoriesActives } from "@/lib/prefs";
import type { Prefs, Profile } from "@/lib/types";

/** Nombre de réponses avant le premier bilan (la synthèse demande au moins 10 réponses au total). */
const OBJECTIF = 12;

export default function Bienvenue() {
  const [etape, setEtape] = useState<"formats" | "jeu" | "bilan">("formats");
  const [p, setP] = useState<Profile | null>(null);
  const [enCours, setEnCours] = useState(false);
  const jeu = useJeu(etape === "jeu" ? "melange" : null);
  const depart = useRef<number | null>(null);

  useEffect(() => {
    api<Profile>("/api/profile").then(setP, () => {});
  }, []);

  // Réponses données pendant cet accueil (un compte qui revient ici ne recommence pas à zéro).
  const total = jeu.etat?.repondus ?? 0;
  if (jeu.etat && depart.current === null) depart.current = total;
  const faites = total - (depart.current ?? total);
  const pret = faites >= OBJECTIF || (faites > 0 && total >= OBJECTIF);

  if (!p) return <p className="muted">Chargement…</p>;
  const cats = categoriesActives(p.prefs);
  const ecrans = cats.includes("film") || cats.includes("serie");
  const setPrefs = (patch: Partial<Prefs>) => setP({ ...p, prefs: { ...p.prefs, ...patch } });

  async function commencer() {
    if (!p) return;
    setEnCours(true);
    try {
      await api("/api/profile", { method: "PUT", body: JSON.stringify(p) });
      setEtape("jeu");
    } finally {
      setEnCours(false);
    }
  }

  async function bilan() {
    const e = await jeu.synthese();
    if (e?.resume) {
      setP(await api<Profile>("/api/profile"));
      setEtape("bilan");
    }
  }

  if (etape === "formats")
    return (
      <>
        <h1>Bienvenue sur Flair 👋</h1>
        <p className="sub">Deux minutes de jeu et je te connais. D&apos;abord : qu&apos;est-ce que tu regardes ou lis ?</p>
        <div className="card">
          <Formats prefs={p.prefs} onChange={setPrefs} />
          {ecrans && (
            <>
              <label>Tes plateformes (facultatif)</label>
              <Plateformes choisies={p.plateformes} onChange={(plateformes) => setP({ ...p, plateformes })} />
            </>
          )}
        </div>
        <button style={{ width: "100%" }} onClick={commencer} disabled={enCours}>
          {enCours ? "…" : "C'est parti : le jeu des affiches →"}
        </button>
        <p className="muted" style={{ textAlign: "center" }}>
          <a href="/">Passer pour l&apos;instant</a>
        </p>
      </>
    );

  if (etape === "bilan")
    return (
      <>
        <h1>Voilà ce que j&apos;ai compris 🎯</h1>
        <div className="card">
          <p style={{ marginTop: 0 }}>{jeu.resume}</p>
          {p.prefs.aimes.length > 0 && (
            <>
              <label>Tu aimes</label>
              <div className="chips" style={{ marginTop: 4 }}>
                {p.prefs.aimes.map((g) => (
                  <span key={g} className="chip on">
                    {g}
                  </span>
                ))}
              </div>
            </>
          )}
          {p.prefs.evites.length > 0 && (
            <>
              <label>Moins ton truc</label>
              <div className="chips" style={{ marginTop: 4 }}>
                {p.prefs.evites.map((g) => (
                  <span key={g} className="chip off">
                    {g}
                  </span>
                ))}
              </div>
            </>
          )}
          <p className="muted">Pas tout à fait ça ? Tu peux corriger dans ton profil, ou continuer à jouer pour affiner.</p>
        </div>
        <a href="/">
          <button style={{ width: "100%" }}>✨ Ma première reco</button>
        </a>
        <div className="actions" style={{ justifyContent: "center" }}>
          <a href="/duels">
            <button className="ghost">Continuer à jouer</button>
          </a>
          <a href="/profil">
            <button className="ghost">Voir mon profil</button>
          </a>
        </div>
      </>
    );

  return (
    <>
      <h1>Le jeu des affiches</h1>
      <p className="sub">Vu, pas vu, envie ou pas : réponds à l&apos;instinct. Si tu l&apos;as vu, une note en un tap (ou pas de note).</p>
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".85rem" }}>
          <span>{pret ? "C'est bon, j'ai de quoi faire !" : `${faites} / ${OBJECTIF}`}</span>
          <span className="muted">Les duels arrivent dès que tu as aimé 4 œuvres</span>
        </div>
        <div style={{ height: 6, borderRadius: 3, background: "var(--line)", marginTop: 6, overflow: "hidden" }}>
          <div style={{ width: `${Math.min(100, (faites / OBJECTIF) * 100)}%`, height: "100%", background: "var(--accent)" }} />
        </div>
      </div>
      {pret && (
        <button style={{ width: "100%" }} onClick={bilan} disabled={jeu.occupe}>
          {jeu.occupe ? (<><span className="spinner" />J&apos;analyse tes réponses…</>) : "Voir ce que j'ai compris →"}
        </button>
      )}
      <Question jeu={jeu} mode="melange" />
      {!pret && (
        <p className="muted" style={{ textAlign: "center" }}>
          <a href="/">Arrêter là</a>
        </p>
      )}
    </>
  );
}
