// Mesure le coût d'une session complète de duels, sur une base TEMPORAIRE (jamais la vraie).
// Usage : npx.cmd tsx --conditions react-server scripts/simule-duels.ts
// Charge le profil et le journal de data/seed.json, répond au hasard jusqu'à 50 duels, puis fait la synthèse.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "duels-sim-"));
process.env.DB_PATH = path.join(dir, "sim.db");
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");

(async () => {
  const db = await import("../lib/db");
  const { importSeed } = await import("../lib/seedData");
  const duels = await import("../lib/duels");
  const uid = db.createUser("simulation", "x");
  importSeed(uid);
  const journalAvant = db.listJournal(uid).length;

  let cout = 0;
  let appels = 0;
  let input = 0;
  let output = 0;
  const vus = new Set<string>();
  const t0 = Date.now();
  while (duels.etatDuels(uid).repondus < duels.OBJECTIF) {
    if (!duels.etatDuels(uid).prochain) {
      const u = await duels.remplirFile(uid, 1);
      if (u) {
        cout += u.cout_usd;
        input += u.input;
        output += u.output;
        appels++;
      }
      if (!duels.etatDuels(uid).prochain) throw new Error("Aucun duel généré");
    }
    const d = duels.etatDuels(uid).prochain!;
    const r = Math.random();
    const choix = r < 0.1 ? "passe" : r < 0.5 ? "a" : r < 0.85 ? "b" : r < 0.93 ? "deux" : "aucun";
    const vuA = Math.random() < 0.7;
    const vuB = Math.random() < 0.7;
    for (const o of [d.a, d.b]) vus.add(`${o.titre} (${o.annee})`);
    console.log(`${duels.etatDuels(uid).repondus + 1}. [${d.axe}] ${d.a.titre} (${d.a.annee}) vs ${d.b.titre} (${d.b.annee}) → ${choix}`);
    duels.repondre(uid, d.id, choix, vuA, vuB);
  }
  const s = await duels.synthese(uid);
  const duree = Math.round((Date.now() - t0) / 1000);

  // Contrôles : aucune œuvre du journal de départ proposée, aucune œuvre jouée deux fois.
  const ls = db.getDb().prepare("SELECT a, b FROM duels WHERE user_id = ?").all(uid) as { a: string; b: string }[];
  const oeuvres = ls.flatMap((l) => [JSON.parse(l.a), JSON.parse(l.b)]);
  const cles = oeuvres.map((o) => `${o.media}:${o.tmdb_id ?? o.titre}`);
  const doublons = cles.length - new Set(cles).size;
  const seed = JSON.parse(fs.readFileSync("data/seed.json", "utf8"));
  const idsSeed = new Set((seed.journal as unknown[][]).filter((r) => r[11]).map((r) => `${r[12]}:${r[11]}`));
  const dejaVus = cles.filter((c) => idsSeed.has(c));

  console.log("\n--- Résultat ---");
  console.log(`Appels Haiku (lots) : ${appels}, + 1 synthèse`);
  console.log(`Tokens : ${input + s.usage.input} entrée, ${output + s.usage.output} sortie`);
  console.log(`Coût génération : ${cout.toFixed(4)} $ ; synthèse : ${s.usage.cout_usd.toFixed(4)} $ ; total : ${(cout + s.usage.cout_usd).toFixed(4)} $`);
  console.log(`Durée : ${duree} s ; duels générés : ${ls.length}`);
  console.log(`Œuvres jouées deux fois : ${doublons} ; œuvres du journal proposées : ${dejaVus.length} ${dejaVus.join(", ")}`);
  console.log(`Journal : ${journalAvant} → ${db.listJournal(uid).length} œuvres`);
  console.log(`Synthèse : ${s.resume}`);
  const p = db.getProfile(uid).prefs;
  console.log(`Références : ${p.references.split("\n").pop()}`);
  console.log(`Aimés : ${p.aimes.join(", ")}\nÀ éviter : ${p.evites.join(", ")}`);
  db.getDb().close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
