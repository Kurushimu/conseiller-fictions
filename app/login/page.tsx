"use client";

import { useState } from "react";

export default function Login() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/auth/${mode}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password, invite }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Erreur");
    window.location.href = mode === "signup" ? "/profil" : "/";
  }

  return (
    <>
      <h1>🎬 Flair</h1>
      <p className="sub">L&apos;appli qui a du flair pour tes goûts : films, séries, animés et lectures.</p>
      <p className="sub">Ton pote cinéphile et lecteur, qui connaît tes goûts.</p>
      <div className="tabs">
        <button className={mode === "login" ? "" : "ghost"} onClick={() => setMode("login")}>Connexion</button>
        <button className={mode === "signup" ? "" : "ghost"} onClick={() => setMode("signup")}>Créer un compte</button>
      </div>
      <form onSubmit={submit}>
        <label>Pseudo</label>
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        <label>Mot de passe</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          required
        />
        {mode === "signup" && (
          <>
            <label>Code d&apos;invitation</label>
            <input value={invite} onChange={(e) => setInvite(e.target.value)} required />
          </>
        )}
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy} style={{ width: "100%", marginTop: 16 }}>
          {mode === "login" ? "Se connecter" : "Créer mon compte"}
        </button>
      </form>
    </>
  );
}
