"use client";

import { useEffect, useState } from "react";

interface Candidat {
  id: number;
  titre: string;
  statut: string;
  choisie: boolean;
  modifiee: boolean;
}

/** Aperçu et retrait des œuvres ajoutées par l'ancien jeu de duels sans choix explicite. */
export default function Nettoyage({ onFini }: { onFini?: () => void }) {
  const [liste, setListe] = useState<Candidat[]>([]);
  const [coches, setCoches] = useState<Set<number>>(new Set());
  const [fini, setFini] = useState("");
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    fetch("/api/nettoyage")
      .then((r) => (r.ok ? r.json() : []))
      .then((l: Candidat[]) => {
        setListe(l);
        // Cochées par défaut : celles qu'il n'a pas choisies et pas retouchées depuis.
        setCoches(new Set(l.filter((c) => !c.choisie && !c.modifiee).map((c) => c.id)));
      })
      .catch(() => {});
  }, []);

  if (fini) return <div className="card">{fini}</div>;
  if (!liste.length) return null;

  const basculer = (id: number) =>
    setCoches((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function valider(ids: number[]) {
    setEnvoi(true);
    const r = await fetch("/api/nettoyage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) });
    const data = await r.json().catch(() => ({ retires: 0 }));
    setFini(ids.length ? `✓ ${data.retires} œuvre(s) retirée(s) du journal.` : "✓ D'accord, je garde tout.");
    onFini?.();
  }

  return (
    <div className="card">
      <strong>🧹 À vérifier : ajouts de l&apos;ancien jeu de duels</strong>
      <p className="muted" style={{ marginTop: 4 }}>
        Il ajoutait les deux affiches de chaque duel comme « vues », même sans que tu le dises. J&apos;ai coché celles que tu n&apos;avais pas
        choisies : décoche celles que tu as vraiment vues, puis retire le reste.
      </p>
      {liste.map((c) => (
        <label key={c.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", fontWeight: "normal" }}>
          <input type="checkbox" checked={coches.has(c.id)} onChange={() => basculer(c.id)} style={{ width: "auto" }} />
          <span>
            {c.titre} <span className="muted">· {c.statut}{c.choisie ? " · tu l'avais choisie" : ""}{c.modifiee ? " · modifiée depuis" : ""}</span>
          </span>
        </label>
      ))}
      <div className="actions">
        <button disabled={envoi} onClick={() => valider([...coches])}>
          Retirer les {coches.size} cochée(s)
        </button>
        <button className="ghost" disabled={envoi} onClick={() => valider([])}>
          Tout garder
        </button>
      </div>
    </div>
  );
}
