// Écrit ton profil et ton journal actuels (base locale) dans data/seed.json,
// pour les retrouver en ligne : à la création du compte SEED_USERNAME, ou avec `npm run seed`.
// Usage : npm run export -- <pseudo>
import { findUser } from "../lib/db";
import { exportSeed } from "../lib/seedData";

const username = process.argv[2];
if (!username) {
  console.error("Usage : npm run export -- <pseudo>");
  process.exit(1);
}
const user = findUser(username);
if (!user) {
  console.error(`Aucun compte « ${username} » dans la base locale.`);
  process.exit(1);
}
const n = exportSeed(user.id);
console.log(`Profil et journal de « ${user.username} » écrits dans data/seed.json (${n} œuvres).`);
