"use client";

import { useState } from "react";
import CodeRecup from "@/components/CodeRecup";

type Mode = "login" | "signup" | "oubli";

export default function Login() {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Code de récupération à montrer une fois (après inscription ou récupération), puis redirection.
  const [aMontrer, setAMontrer] = useState<{ code: string; vers: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/auth/${mode}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password, invite, code }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Erreur");
    if (data.code) return setAMontrer({ code: data.code, vers: mode === "signup" ? "/bienvenue" : "/" });
    window.location.href = mode === "signup" ? "/bienvenue" : "/";
  }

  const changer = (m: Mode) => {
    setMode(m);
    setError(null);
  };

  if (aMontrer) {
    return (
      <>
        <h1>🎬 Flair</h1>
        <p className="sub">{mode === "oubli" ? "Mot de passe changé, tu es connecté. Ton ancien code ne marche plus : voici le nouveau." : "Compte créé !"}</p>
        <CodeRecup code={aMontrer.code} suite={() => (window.location.href = aMontrer.vers)} />
      </>
    );
  }

  return (
    <>
      <h1>🎬 Flair</h1>
      <p className="sub">L&apos;appli qui a du flair pour tes goûts : films, séries, animés et lectures.</p>
      <p className="sub">Ton pote cinéphile et lecteur, qui connaît tes goûts.</p>
      <div className="tabs">
        <button className={mode === "login" ? "" : "ghost"} onClick={() => changer("login")}>Connexion</button>
        <button className={mode === "signup" ? "" : "ghost"} onClick={() => changer("signup")}>Créer un compte</button>
      </div>
      <form onSubmit={submit}>
        {mode === "oubli" && (
          <p className="muted">
            Saisis ton pseudo, le code de récupération reçu à l&apos;inscription (ou créé dans ton Profil) et un nouveau mot de passe. Pas de code ?
            Demande un lien de réinitialisation à l&apos;admin de Flair.
          </p>
        )}
        <label>Pseudo</label>
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        {mode === "oubli" && (
          <>
            <label>Code de récupération</label>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" required />
          </>
        )}
        <label>{mode === "oubli" ? "Nouveau mot de passe" : "Mot de passe"}</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={mode === "login" ? undefined : 8}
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
          {mode === "login" ? "Se connecter" : mode === "signup" ? "Créer mon compte" : "Changer mon mot de passe"}
        </button>
        {mode === "login" && (
          <button type="button" className="ghost" onClick={() => changer("oubli")} style={{ width: "100%", marginTop: 8 }}>
            Mot de passe oublié ?
          </button>
        )}
        {mode === "oubli" && (
          <button type="button" className="ghost" onClick={() => changer("login")} style={{ width: "100%", marginTop: 8 }}>
            Retour à la connexion
          </button>
        )}
      </form>
    </>
  );
}
