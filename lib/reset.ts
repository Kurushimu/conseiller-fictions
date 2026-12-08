// Réinitialisation de mot de passe sans e-mail : on définit RESET_USER et RESET_PASSWORD dans les
// variables Railway. Le nouveau mot de passe est appliqué une seule fois (au premier essai de connexion
// qui suit), puis ignoré : on garde seulement une empreinte de la demande, jamais le mot de passe.
import crypto from "node:crypto";
import { getDb } from "./db";

let dejaVerifie = "";

export function appliquerReset(): void {
  const user = process.env.RESET_USER?.trim();
  const mdp = process.env.RESET_PASSWORD;
  if (!user || !mdp) return;
  const empreinte = crypto.createHash("sha256").update(`${user.toLowerCase()}\n${mdp}`).digest("hex");
  if (empreinte === dejaVerifie) return;
  const d = getDb();
  d.exec("CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)");
  const fait = d.prepare("SELECT valeur FROM meta WHERE cle = 'reset'").get() as { valeur: string } | undefined;
  dejaVerifie = empreinte;
  if (fait?.valeur === empreinte) return; // déjà appliquée : on ne réécrase pas un mot de passe changé depuis
  if (mdp.length < 8) {
    console.warn("[reset] RESET_PASSWORD trop court (8 caractères minimum) : ignoré.");
    return;
  }
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(mdp, salt, 32);
  const res = d.prepare("UPDATE users SET pass_hash = ? WHERE username = ? COLLATE NOCASE").run(`${salt.toString("hex")}:${hash.toString("hex")}`, user);
  if (Number(res.changes) === 0) {
    console.warn(`[reset] Aucun compte « ${user} » : rien à réinitialiser.`);
    dejaVerifie = ""; // on réessaiera si le compte est créé plus tard
    return;
  }
  d.prepare("INSERT OR REPLACE INTO meta (cle, valeur) VALUES ('reset', ?)").run(empreinte);
  console.log(`[reset] Mot de passe réinitialisé pour « ${user} ». Tu peux retirer RESET_USER et RESET_PASSWORD.`);
}