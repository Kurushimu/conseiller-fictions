"use client";

import { useEffect, useState } from "react";
import Nettoyage from "@/components/Nettoyage";
import { type Mode, Question, useJeu } from "@/components/JeuGouts";

const MODES: { mode: Mode; label: string }[] = [
  { mode: "tri", label: "⚡ Tri rapide" },
  { mode: "duels", label: "⚔️ Duels" },
  { mode: "melange", label: "🔀 Mélange" },
];

export default function Affiner() {
  const [mode, setMode] = useState<Mode | null>(null);
  const jeu = useJeu(mode);
  const { etat, occupe, resume } = jeu;

  useEffect(() => {
    setMode((localStorage.getItem("affiner-mode") as Mode | null) ?? "melange");
    // Ancien filtre « Juste pour cette session », retiré : on l'oublie.
    sessionStorage.removeItem("affiner-focus");
  }, []);

  const choisirMode = (m: Mode) => {
    setMode(m);
    localStorage.setItem("affiner-mode", m);
  };

  const n = etat?.repondus ?? 0;
  const palier = etat?.palier ?? 25;
  const cible = etat?.prochainPalier ?? palier;
  const fait = n - (cible - palier);

  return (
    <>
      <a href="/profil" className="muted" style={{ textDecoration: "none" }}>
        ← Mon profil
      </a>
      <h1>Affiner mes goûts</h1>
      <p className="sub">Une affiche à la fois, aussi longtemps que tu veux. Ton profil se met à jour tout seul toutes les {palier} réponses.</p>

      <div className="chips">
        {MODES.map((x) => (
          <button key={x.mode} className={`chip ${mode === x.mode ? "on" : ""}`} onClick={() => choisirMode(x.mode)} disabled={occupe && mode === x.mode}>
            {x.label}
          </button>
        ))}
      </div>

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
            Tu retrouves ce que j&apos;ai compris dans <a href="/profil">ton profil</a>. Prochaine mise à jour à {cible} réponses.
          </p>
        </div>
      )}

      <Nettoyage />

      <Question jeu={jeu} mode={mode} />

      {n >= 10 && !resume && (
        <div className="actions">
          <button className="ghost" disabled={occupe || !mode} onClick={jeu.synthese}>
            Mettre mon profil à jour maintenant
          </button>
        </div>
      )}
    </>
  );
}
