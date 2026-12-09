"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Partage = { token: string | null; chemin: string | null };

/** Lien public de la liste d'envies (les œuvres cochées « 🎁 Idée cadeau »). */
export default function ListeEnvies({ nb }: { nb: number }) {
  const [p, setP] = useState<Partage | null>(null);
  const [info, setInfo] = useState("");

  useEffect(() => {
    api<Partage>("/api/partage").then(setP, () => {});
  }, []);
  if (!p) return null;
  const url = p.chemin ? `${window.location.origin}${p.chemin}` : null;

  async function creer() {
    setP(await api<Partage>("/api/partage", { method: "POST" }));
    setInfo(p?.token ? "Nouveau lien créé : l'ancien ne marche plus." : "");
  }
  async function arreter() {
    setP(await api<Partage>("/api/partage", { method: "DELETE" }));
    setInfo("Partage arrêté : le lien ne marche plus.");
  }
  async function partager() {
    if (!url) return;
    if (navigator.share) {
      await navigator.share({ title: "Ma liste d'envies", text: "Mes idées de cadeaux (films, séries, livres) :", url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url);
      setInfo("Lien copié ✓");
    }
  }

  return (
    <details className="card">
      <summary>🎁 Ma liste d&apos;envies partageable ({nb} idée{nb > 1 ? "s" : ""} cadeau)</summary>
      <p className="muted">
        Coche « 🎁 Idée cadeau » sur une œuvre (ou le bouton 🎁 d&apos;une reco). Tes proches voient seulement ces titres et ce que tu possèdes
        déjà, sans compte, rien d&apos;autre de ton journal.
      </p>
      {url ? (
        <>
          <input readOnly value={url} onFocus={(e) => e.target.select()} />
          <div className="actions">
            <button onClick={partager}>Partager le lien</button>
            <button className="ghost" onClick={creer}>
              Nouveau lien
            </button>
            <button className="danger" onClick={arreter}>
              Arrêter le partage
            </button>
          </div>
        </>
      ) : (
        <div className="actions">
          <button onClick={creer}>Créer un lien de partage</button>
        </div>
      )}
      {info && <p className="muted">{info}</p>}
    </details>
  );
}
