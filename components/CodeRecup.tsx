"use client";

import { useState } from "react";

/** Affiche un code de récupération une seule fois, avec un bouton pour le copier. */
export default function CodeRecup({ code, suite, libelleSuite = "C'est noté, continuer" }: { code: string; suite?: () => void; libelleSuite?: string }) {
  const [copie, setCopie] = useState(false);
  const [note, setNote] = useState(false);

  async function copier() {
    try {
      await navigator.clipboard.writeText(code);
      setCopie(true);
      setTimeout(() => setCopie(false), 2000);
    } catch {
      /* presse-papiers indisponible : le code reste sélectionnable */
    }
  }

  return (
    <div className="card">
      <h2>🔑 Ton code de récupération</h2>
      <p className="muted">
        Il sert si tu oublies ton mot de passe. Garde-le dans un endroit sûr (gestionnaire de mots de passe, note privée). Il ne sera plus jamais
        affiché.
      </p>
      <p style={{ fontFamily: "monospace", fontSize: 22, letterSpacing: 1, textAlign: "center", userSelect: "all", margin: "14px 0" }}>{code}</p>
      <div className="actions">
        <button className="ghost" onClick={copier}>
          {copie ? "Copié ✓" : "Copier"}
        </button>
      </div>
      {suite && (
        <>
          <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
            <input type="checkbox" checked={note} onChange={(e) => setNote(e.target.checked)} style={{ width: "auto" }} />
            J&apos;ai mis ce code de côté
          </label>
          <button disabled={!note} onClick={suite} style={{ width: "100%", marginTop: 12 }}>
            {libelleSuite}
          </button>
        </>
      )}
    </div>
  );
}
