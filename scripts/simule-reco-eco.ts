// Mesure le coût et la durée d'une reco en mode éco (Haiku), sur une base TEMPORAIRE.
// Usage : npx.cmd tsx --conditions react-server scripts/simule-reco-eco.ts ["mon envie"]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reco-eco-"));
process.env.DB_PATH = path.join(dir, "sim.db");
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
const envie = process.argv[2] ?? "Un film ce soir, épique, avec des personnages qui construisent quelque chose, pas trop long";

(async () => {
  const db = await import("../lib/db");
  const { importSeed } = await import("../lib/seedData");
  const { recommend, MODEL_ECO } = await import("../lib/recommend");
  const uid = db.createUser("simulation", "x");
  importSeed(uid);
  const t0 = Date.now();
  const r = await recommend(db.getProfile(uid), db.listJournal(uid), envie, [], MODEL_ECO);
  console.log(`Envie : ${envie}`);
  for (const x of r.recommandations) console.log(`- [${x.slot}] ${x.titre_vf} (${x.annee}) · ${x.format} · ${x.pourquoi.slice(0, 140)}…`);
  console.log(`Écartés par les garde-fous : ${r.exclus.length ? r.exclus.join(" ; ") : "aucun"}`);
  console.log(`Modèle : ${r.usage.modeles.join(", ")} · ${((Date.now() - t0) / 1000).toFixed(0)} s · coût ${r.usage.cout_usd?.toFixed(4)} $`);
  console.log(`Tokens : entrée ${r.usage.input}, cache lu ${r.usage.cache_read}, écrit ${r.usage.cache_write}, sortie ${r.usage.output}`);
  db.getDb().close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
