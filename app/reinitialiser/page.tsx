"use client";

import { useEffect, useState } from "react";
import CodeRecup from "@/components/CodeRecup";

// Le jeton est dans le fragment (#...) : il n'est jamais envoyé au serveur dans l'URL ni dans les journaux.
export default function Reinitialiser() {
  const [jeton, setJeton] = useState("");
  const [pseudo, setPseudo] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);

  useEffect(() => {
    const j = window.location.hash.slice(1);
    setJeton(j);
    if (!j) return setErreur("Lien incomplet. Copie bien le lien entier.");
    fetch(`/api/auth/lien?jeton=${encodeURIComponent(j)}`)
      .then(async (r) => {
        const d = await r.json();
        if (r.ok) setPseudo(d.username);
        else setErreur(d.error ?? "Lien invalide.");
      })
      .catch(() => setErreur("Impossible de vérifier le lien."));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErreur(null);
    const r = await fetch("/api/auth/lien", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jeton, password }) });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) return setErreur(d.error ?? "Erreur");
    history.replaceState(null, "", "/reinitialiser");
    setCode(d.code);
  }

  return (
    <>
      <h1>🔐 Nouveau mot de passe</h1>
      {code ? (
        <>
          <p className="sub">C&apos;est fait, tu es connecté.</p>
          <CodeRecup code={code} suite={() => (window.location.href = "/")} />
        </>
      ) : pseudo ? (
        <form onSubmit={submit}>
          <p className="sub">Compte : {pseudo}. Ce lien ne marche qu&apos;une fois.</p>
          <label>Nouveau mot de passe</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
          {erreur && <p className="error">{erreur}</p>}
          <button type="submit" disabled={busy} style={{ width: "100%", marginTop: 16 }}>
            Changer mon mot de passe
          </button>
        </form>
      ) : erreur ? (
        <>
          <p className="error">{erreur}</p>
          <a href="/login" className="chip">Retour à la connexion</a>
        </>
      ) : (
        <p className="muted">Vérification du lien…</p>
      )}
    </>
  );
}
