// Importe data/seed.json (profil + journal de départ) dans un compte existant.
// Usage : npm run seed -- <pseudo>
// Attention : remplace le profil et le journal actuels de ce compte.
import fs from "node:fs";
import { findUser } from "../lib/db";
import { importSeed } from "../lib/seedData";
import { linkJournal } from "../lib/tmdbLink";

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
const n = importSeed(user.id);
console.log(`Journal de départ importé dans le compte « ${user.username} » (${n} œuvres).`);

// Rattache films et séries à TMDB (si la clé est dans .env.local).
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
linkJournal(user.id).then(({ relies, introuvables, fusions }) => {
  if (fusions.length) console.log(`Doublons fusionnés :\n- ${fusions.join("\n- ")}`);
  if (!relies && !introuvables.length) return console.log("TMDB non configuré : rattachement fait plus tard par l'appli.");
  console.log(`TMDB : ${relies} œuvre(s) rattachée(s).`);
  if (introuvables.length) console.log(`Pas trouvées sur TMDB (à corriger dans le journal) : ${introuvables.join(" ; ")}`);
});
