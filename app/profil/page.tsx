"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { PLATEFORMES } from "@/lib/platforms";
import type { Profile } from "@/lib/types";

export default function Profil() {
  const [p, setP] = useState<(Profile & { username: string }) | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<Profile & { username: string }>("/api/profile").then(setP, () => {});
  }, []);

  if (!p) return <p className="muted">Chargement…</p>;

  const toggle = (nom: string) =>
    setP({ ...p, plateformes: p.plateformes.includes(nom) ? p.plateformes.filter((x) => x !== nom) : [...p.plateformes, nom] });

  async function save() {
    await api("/api/profile", { method: "PUT", body: JSON.stringify(p) });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <>
      <h1>Mon profil de goûts</h1>
      <p className="sub">Connecté en tant que {p.username}. Plus c&apos;est précis, meilleures sont les recos.</p>
      <label>Mes goûts, en quelques lignes</label>
      <textarea style={{ minHeight: 260 }} value={p.texte} onChange={(e) => setP({ ...p, texte: e.target.value })} />
      <label>Mes plateformes</label>
      <div className="chips">
        {PLATEFORMES.map((x) => (
          <button key={x.nom} className={`chip ${p.plateformes.includes(x.nom) ? "on" : ""}`} onClick={() => toggle(x.nom)}>
            {x.nom}
          </button>
        ))}
      </div>
      <label>Langue</label>
      <select value={p.langue} onChange={(e) => setP({ ...p, langue: e.target.value })}>
        <option>indifférent</option>
        <option>VF</option>
        <option>VOSTFR</option>
      </select>
      <div className="actions">
        <button onClick={save}>{saved ? "Enregistré ✓" : "Enregistrer"}</button>
        <button className="ghost" onClick={logout}>Se déconnecter</button>
      </div>
    </>
  );
}
