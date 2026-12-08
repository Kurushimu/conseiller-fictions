"use client";

import { useState } from "react";

type Resultat = { lus: number; ajoutes: number; completes: number; inchanges: number; pseudo?: string };

const resume = (r: Resultat) =>
  `${r.lus} film(s) lu(s) : ${r.ajoutes} ajouté(s), ${r.completes} complété(s), ${r.inchanges} déjà à jour.`;

/** Import de l'export Letterboxd + synchro du flux RSS public. */
export default function Letterboxd({ pseudo, onPseudo }: { pseudo: string; onPseudo?: (p: string) => void }) {
  const [saisie, setSaisie] = useState(pseudo ?? "");
  const [occupe, setOccupe] = useState<"" | "import" | "sync">("");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  async function envoyer(url: string, init: RequestInit, mode: "import" | "sync") {
    setOccupe(mode);
    setMessage(null);
    try {
      const res = await fetch(url, init);
      if (res.status === 401) window.location.href = "/login";
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erreur");
      setMessage({ ok: true, texte: resume(data) + " Les fiches TMDB se rattachent dans la foulée." });
      if (data.pseudo) onPseudo?.(data.pseudo);
    } catch (e) {
      setMessage({ ok: false, texte: e instanceof Error ? e.message : "Erreur" });
    } finally {
      setOccupe("");
    }
  }

  function importer(fichiers: FileList | null) {
    if (!fichiers?.length) return;
    const form = new FormData();
    for (const f of Array.from(fichiers)) form.append("fichiers", f);
    envoyer("/api/letterboxd/import", { method: "POST", body: form }, "import");
  }

  function synchroniser() {
    envoyer(
      "/api/letterboxd/sync",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pseudo: saisie }) },
      "sync",
    );
  }

  return (
    <div className="card" id="letterboxd">
      <h2>Letterboxd</h2>
      <p className="muted">
        Films vus, notes (converties sur 10) et watchlist (en « À voir / lire »). Les doublons sont fusionnés, rien n&apos;est
        rétrogradé.
      </p>

      <label>Importer ton export complet</label>
      <p className="muted">
        Sur Letterboxd : Settings → Data → Export your data. Envoie le ZIP tel quel (ou les CSV).
      </p>
      <input type="file" accept=".zip,.csv" multiple disabled={!!occupe} onChange={(e) => importer(e.target.files)} />
      {occupe === "import" && <p className="muted">Import en cours…</p>}

      <label>Synchroniser automatiquement</label>
      <p className="muted">
        Avec ton pseudo, tes derniers films notés sont repris avant chaque demande (au plus toutes les 6 h). Le profil doit être
        public.
      </p>
      <div className="actions">
        <input value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="ton pseudo (letterboxd.com/pseudo)" />
        <button onClick={synchroniser} disabled={!!occupe || !saisie.trim()}>
          {occupe === "sync" ? "Synchro…" : "Synchroniser"}
        </button>
      </div>

      {message && <p className={message.ok ? "muted" : "error"}>{message.texte}</p>}
    </div>
  );
}
