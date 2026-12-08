// Mesure le coût d'une session « Affiner mes goûts » (50 réponses), sur une base TEMPORAIRE (jamais la vraie).
// Usage : npx.cmd tsx --conditions react-server scripts/simule-duels.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "affiner-sim-"));
process.env.DB_PATH = path.join(dir, "sim.db");
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");

const REPONSES = ["vu_aime", "vu_aime", "vu_moyen", "vu_pas_aime", "reprendre", "drop_decroche", "drop_pas_aime", "tente", "tente", "bof"] as const;

(async () => {
  const db = await import("../lib/db");
  const { importSeed } = await import("../lib/seedData");
  const af = await import("../lib/duels");
  const uid = db.createUser("simulation", "x");
  importSeed(uid);
  const avant = db.listJournal(uid).length;

  let total = { cout_usd: 0, input: 0, output: 0 };
  const t0 = Date.now();
  while (af.etat(uid).repondus < af.OBJECTIF) {
    if (!af.prochain(uid)) {
      const u = await af.remplir(uid);
      total = { cout_usd: total.cout_usd + u.cout_usd, input: total.input + u.input, output: total.output + u.output };
      if (!af.prochain(uid)) throw new Error("Rien à proposer");
    }
    const p = af.prochain(uid)!;
    const n = af.etat(uid).repondus + 1;
    if (p.type === "tri") {
      const r = REPONSES[Math.floor(Math.random() * REPONSES.length)];
      console.log(`${n}. TRI [${p.axe}] ${p.oeuvre.titre} (${p.oeuvre.annee}) → ${r}`);
      af.repondreTri(uid, p.id, r);
    } else {
      const c = (["a", "b", "a", "b", "deux"] as const)[Math.floor(Math.random() * 5)];
      console.log(`${n}. DUEL [${p.axe}] ${p.a.titre} vs ${p.b.titre} → ${c}`);
      af.repondreDuel(uid, p.id, c);
    }
    // En vrai, la suite se prépare en arrière-plan pendant qu'il répond : on la compte pareil.
    if (af.etat(uid).repondus % 4 === 0) {
      const u = await af.remplir(uid);
      total = { cout_usd: total.cout_usd + u.cout_usd, input: total.input + u.input, output: total.output + u.output };
    }
  }
  const s = await af.synthese(uid);
  const e = af.etat(uid);
  const j = db.listJournal(uid);
  console.log("\n--- Résultat ---");
  console.log(`${e.tri} affiches triées, ${e.duels} duels, en ${Math.round((Date.now() - t0) / 1000)} s`);
  console.log(`Tokens : ${total.input + s.usage.input} entrée, ${total.output + s.usage.output} sortie`);
  console.log(`Coût : génération ${total.cout_usd.toFixed(4)} $ + synthèse ${s.usage.cout_usd.toFixed(4)} $ = ${(total.cout_usd + s.usage.cout_usd).toFixed(4)} $`);
  console.log(`Journal : ${avant} → ${j.length} (à reprendre ${j.filter((x) => x.statut === "À reprendre").length}, abandonnés ${j.filter((x) => x.statut === "Abandonné").length}, à voir ${j.filter((x) => x.statut === "À voir / lire").length})`);
  console.log(`Synthèse : ${s.resume}`);
  console.log(`Références : ${db.getProfile(uid).prefs.references.split("\n").pop()}`);
  db.getDb().close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
