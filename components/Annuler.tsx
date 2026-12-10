"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Version = { id: number; created_at: string; raison: string; nb: number };

/** « il y a 3 min » à partir d'une date SQLite en UTC (« 2026-12-09 10:52:34 »). */
export function ilYa(createdAt: string, maintenant = Date.now()): string {
  const s = Math.max(0, Math.round((maintenant - Date.parse(createdAt.replace(" ", "T") + "Z")) / 1000));
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  const j = Math.round(s / 86400);
  return `il y a ${j} jour${j > 1 ? "s" : ""}`;
}

/**
 * Bouton « Annuler la dernière modification » + versions précédentes du journal.
 * `rafraichir` change à chaque modification du journal, pour relire les versions.
 */
export default function Annuler({ rafraichir, onFini }: { rafraichir: number; onFini: () => void }) {
  const [versions, setVersions] = useState<Version[]>([]);
  const [aConfirmer, setAConfirmer] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    api<Version[]>("/api/versions").then(setVersions, () => {});
  }, [rafraichir]);

  async function revenir(v: Version) {
    if (aConfirmer !== v.id) {
      setAConfirmer(v.id);
      return;
    }
    setAConfirmer(null);
    try {
      await api("/api/versions", { method: "POST", body: JSON.stringify({ id: v.id }) });
      setMessage(`↩️ Journal remis comme avant « ${v.raison} ». Tu peux revenir en arrière si besoin.`);
      setVersions(await api<Version[]>("/api/versions"));
      onFini();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Erreur");
    }
  }

  if (!versions.length) return message ? <p className="muted">{message}</p> : null;
  const [derniere, ...autres] = versions;
  return (
    <div className="card" style={{ padding: 10 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="muted" style={{ flex: 1 }}>
          Dernière modif : {derniere.raison} · {ilYa(derniere.created_at)}
        </span>
        <button className="ghost" style={{ padding: "6px 10px", fontSize: ".85rem" }} onClick={() => revenir(derniere)}>
          {aConfirmer === derniere.id ? "Sûr ? Touche encore" : "↩️ Annuler"}
        </button>
      </div>
      {message && <p className="muted">{message}</p>}
      {autres.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary>Versions précédentes ({autres.length}), sauvegardées automatiquement</summary>
          {autres.map((v) => (
            <div key={v.id} className="row" style={{ justifyContent: "space-between", marginTop: 6 }}>
              <span className="muted" style={{ flex: 1 }}>
                Avant « {v.raison} » · {ilYa(v.created_at)} · {v.nb} œuvres
              </span>
              <button className="ghost" style={{ padding: "4px 8px", fontSize: ".8rem" }} onClick={() => revenir(v)}>
                {aConfirmer === v.id ? "Sûr ?" : "Revenir ici"}
              </button>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
