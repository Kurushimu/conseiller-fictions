// Sauvegarde automatique de toute la base (comptes, profils, journaux) dans un dossier à côté d'elle.
// Sur Railway, le dossier est sur le volume /data : il survit aux redéploiements.
// Une copie par jour, les 14 dernières sont gardées.
import fs from "node:fs";
import path from "node:path";
import { DB_PATH, getDb } from "./db";

export const DOSSIER_SAUVEGARDES = path.join(path.dirname(DB_PATH), "sauvegardes");
const GARDEES = 14;
const SIX_HEURES = 6 * 3600 * 1000;

/** Copie la base du jour si elle n'existe pas encore. Renvoie le chemin créé, ou null. */
export function sauvegarderBase(maintenant = new Date(), dossier = DOSSIER_SAUVEGARDES): string | null {
  fs.mkdirSync(dossier, { recursive: true });
  const fichier = path.join(dossier, `conseiller-${maintenant.toISOString().slice(0, 10)}.db`);
  if (fs.existsSync(fichier)) return null;
  // VACUUM INTO écrit une copie cohérente, même pendant que l'appli tourne.
  getDb().prepare("VACUUM INTO ?").run(fichier);
  const anciennes = fs
    .readdirSync(dossier)
    .filter((f) => /^conseiller-\d{4}-\d{2}-\d{2}\.db$/.test(f))
    .sort()
    .reverse()
    .slice(GARDEES);
  for (const f of anciennes) fs.rmSync(path.join(dossier, f), { force: true });
  return fichier;
}

let lance = false;

/** Au démarrage du serveur : une sauvegarde tout de suite, puis une vérification toutes les 6 h. */
export function lancerSauvegardes() {
  if (lance) return;
  lance = true;
  const tenter = () => {
    try {
      const f = sauvegarderBase();
      if (f) console.log(`[sauvegarde] Base copiée dans ${f}`);
    } catch (err) {
      console.error("[sauvegarde] Échec :", err);
    }
  };
  tenter();
  setInterval(tenter, SIX_HEURES).unref();
}
