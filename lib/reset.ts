// Réinitialisation de secours, sans e-mail : on définit RESET_USER et RESET_PASSWORD dans les
// variables Railway. Le nouveau mot de passe est appliqué une seule fois (au démarrage, à la première
// connexion ou à la vérification /api/auth/reset), puis ignoré : on garde seulement une empreinte
// de la demande, jamais le mot de passe.
import crypto from "node:crypto";
import { getDb } from "./db";

export type EtatReset =
  | { actif: false }
  | { actif: true; resultat: "applique" | "deja_applique" | "compte_introuvable" | "trop_court"; compte?: string };

let dernier: { empreinte: string; etat: EtatReset } | null = null;

/** Le mot de passe demandé, sans les espaces ajoutés par erreur au début ou à la fin (clavier de téléphone). */
export function motDePasseReset(): string | null {
  const m = process.env.RESET_PASSWORD?.trim();
  return m ? m : null;
}

export function appliquerReset(): EtatReset {
  // Sans RESET_USER, c'est le compte propriétaire (SEED_USERNAME) qu'on réinitialise.
  const user = process.env.RESET_USER?.trim() || process.env.SEED_USERNAME?.trim();
  const mdp = motDePasseReset();
  if (!user || !mdp) return { actif: false };
  const empreinte = crypto.createHash("sha256").update(`${user.toLowerCase()}\n${mdp}`).digest("hex");
  if (dernier?.empreinte === empreinte && dernier.etat.actif && dernier.etat.resultat !== "compte_introuvable") {
    return dernier.etat.resultat === "applique" ? { ...dernier.etat, resultat: "deja_applique" } : dernier.etat;
  }
  const etat = calculer(user, mdp, empreinte);
  dernier = { empreinte, etat };
  return etat;
}

function calculer(user: string, mdp: string, empreinte: string): EtatReset {
  const d = getDb();
  d.exec("CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)");
  const compte = d.prepare("SELECT id, username FROM users WHERE username = ? COLLATE NOCASE ORDER BY id LIMIT 1").get(user) as
    | { id: number; username: string }
    | undefined;
  if (!compte) {
    console.warn(`[reset] Aucun compte « ${user} » : rien à réinitialiser.`);
    return { actif: true, resultat: "compte_introuvable" };
  }
  const fait = d.prepare("SELECT valeur FROM meta WHERE cle = 'reset'").get() as { valeur: string } | undefined;
  // Déjà appliquée : on ne réécrase pas un mot de passe changé depuis.
  if (fait?.valeur === empreinte) return { actif: true, resultat: "deja_applique", compte: compte.username };
  if (mdp.length < 8) {
    console.warn("[reset] RESET_PASSWORD trop court (8 caractères minimum) : ignoré.");
    return { actif: true, resultat: "trop_court", compte: compte.username };
  }
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(mdp, salt, 32);
  d.prepare("UPDATE users SET pass_hash = ? WHERE id = ?").run(`${salt.toString("hex")}:${hash.toString("hex")}`, compte.id);
  d.prepare("INSERT OR REPLACE INTO meta (cle, valeur) VALUES ('reset', ?)").run(empreinte);
  console.log(`[reset] Mot de passe réinitialisé pour « ${compte.username} ». Tu peux retirer RESET_USER et RESET_PASSWORD.`);
  return { actif: true, resultat: "applique", compte: compte.username };
}
