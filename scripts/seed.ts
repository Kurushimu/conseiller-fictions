// Importe data/seed.json (profil + journal de départ) dans un compte existant.
// Usage : npm run seed -- <pseudo>
// Attention : remplace le profil et le journal actuels de ce compte.
import fs from "node:fs";
import path from "node:path";
import { findUser, getDb } from "../lib/db";
import { cleanPrefs } from "../lib/prefs";
import { linkJournal } from "../lib/tmdbLink";
import type { Profile } from "../lib/types";

type SeedRow = [string, string, string | null, string, string | null, number | null, string | null, string | null, boolean, string | null, string | null];

/** Remplace le profil et le journal d'un compte par le contenu de data/seed.json. */
function importSeed(userId: number, file = path.join(process.cwd(), "data", "seed.json")) {
  const d = getDb();
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as { profile: Profile; journal: SeedRow[] };
  d.exec("BEGIN");
  try {
    d.prepare("DELETE FROM journal WHERE user_id = ?").run(userId);
    d.prepare("INSERT OR REPLACE INTO profile (user_id, texte, plateformes, langue, prefs) VALUES (?, ?, ?, ?, ?)").run(
      userId,
      data.profile.texte,
      JSON.stringify(data.profile.plateformes),
      data.profile.langue,
      JSON.stringify(cleanPrefs(data.profile.prefs)),
    );
    const ins = d.prepare(
      `INSERT INTO journal (user_id, categorie, titre, type, statut, progression, note, plu, deplu, possede, support, possede_detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const r of data.journal) ins.run(userId, r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8] ? 1 : 0, r[9], r[10]);
    d.exec("COMMIT");
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
}


const username = process.argv[2];
if (!username) {
  console.error("Usage : npm run seed -- <pseudo>");
  process.exit(1);
}
const user = findUser(username);
if (!user) {
  console.error(`Aucun compte « ${username} ». Crée-le d'abord dans l'appli.`);
  process.exit(1);
}
importSeed(user.id);
console.log(`Journal de départ importé dans le compte « ${user.username} ».`);

// Rattache films et séries à TMDB (si la clé est dans .env.local).
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
linkJournal(user.id).then(({ relies, introuvables, fusions }) => {
  if (fusions.length) console.log(`Doublons fusionnés :\n- ${fusions.join("\n- ")}`);
  if (!relies && !introuvables.length) return console.log("TMDB non configuré : rattachement fait plus tard par l'appli.");
  console.log(`TMDB : ${relies} œuvre(s) rattachée(s).`);
  if (introuvables.length) console.log(`Pas trouvées sur TMDB (à corriger dans le journal) : ${introuvables.join(" ; ")}`);
});
