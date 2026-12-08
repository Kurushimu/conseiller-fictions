"use client";

import { useEffect, useState } from "react";
import CodeRecup from "@/components/CodeRecup";
import { api } from "@/lib/client";

type Etat = { aCode: boolean; cree: string | null; admin: boolean };

/** Profil : code de récupération, et pour l'admin, création de liens de réinitialisation. */
export default function SecuriteCompte() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [mdp, setMdp] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [cible, setCible] = useState("");
  const [lien, setLien] = useState<{ url: string; username: string } | null>(null);
  const [erreurLien, setErreurLien] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);

  useEffect(() => {
    api<Etat>("/api/recup/code").then(setEtat, () => {});
  }, []);
  if (!etat) return null;

  async function generer(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    try {
      const r = await api<{ code: string }>("/api/recup/code", { method: "POST", body: JSON.stringify({ password: mdp }) });
      setCode(r.code);
      setMdp("");
      setOuvert(false);
      setEtat({ ...etat!, aCode: true });
    } catch (err) {
      setErreur((err as Error).message);
    }
  }

  async function creerLien(e: React.FormEvent) {
    e.preventDefault();
    setErreurLien(null);
    setLien(null);
    try {
      setLien(await api<{ url: string; username: string }>("/api/recup/lien", { method: "POST", body: JSON.stringify({ username: cible }) }));
    } catch (err) {
      setErreurLien((err as Error).message);
    }
  }

  async function copierLien() {
    if (!lien) return;
    try {
      await navigator.clipboard.writeText(lien.url);
      setCopie(true);
      setTimeout(() => setCopie(false), 2000);
    } catch {}
  }

  return (
    <div className="card">
      <h2>🔐 Sécurité du compte</h2>
      {code ? (
        <CodeRecup code={code} suite={() => setCode(null)} libelleSuite="C'est noté" />
      ) : (
        <>
          <p className="muted">
            {etat.aCode
              ? "Tu as un code de récupération. Si tu l'as perdu, crées-en un nouveau : l'ancien ne marchera plus."
              : "Tu n'as pas encore de code de récupération. Crée-le maintenant : sans lui, un mot de passe oublié bloque ton compte."}
          </p>
          {ouvert ? (
            <form onSubmit={generer}>
              <label>Ton mot de passe actuel</label>
              <input type="password" value={mdp} onChange={(e) => setMdp(e.target.value)} autoComplete="current-password" required />
              {erreur && <p className="error">{erreur}</p>}
              <div className="actions">
                <button type="submit">Créer mon code</button>
                <button type="button" className="ghost" onClick={() => setOuvert(false)}>Annuler</button>
              </div>
            </form>
          ) : (
            <div className="actions">
              <button className={etat.aCode ? "ghost" : ""} onClick={() => setOuvert(true)}>
                {etat.aCode ? "Nouveau code de récupération" : "Créer mon code de récupération"}
              </button>
            </div>
          )}
        </>
      )}

      {etat.admin && (
        <form onSubmit={creerLien} style={{ marginTop: 18 }}>
          <label>Admin : débloquer un ami (lien à usage unique, valable 24 h)</label>
          <input value={cible} onChange={(e) => setCible(e.target.value)} placeholder="Pseudo de l'ami" required />
          {erreurLien && <p className="error">{erreurLien}</p>}
          <div className="actions">
            <button type="submit" className="ghost">Créer le lien</button>
          </div>
          {lien && (
            <>
              <p className="muted">Envoie ce lien à {lien.username} en privé. Il ne marche qu&apos;une fois.</p>
              <input readOnly value={lien.url} onFocus={(e) => e.target.select()} />
              <div className="actions">
                <button type="button" onClick={copierLien}>{copie ? "Copié ✓" : "Copier le lien"}</button>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
}
