// Mesure le coût d'un échange type dans « Discuter », sur une base TEMPORAIRE (jamais la vraie).
// Usage : npx.cmd tsx --conditions react-server scripts/simule-discussion.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "discussion-sim-"));
process.env.DB_PATH = path.join(dir, "sim.db");
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");

const MESSAGES = [
  "J'ai vu Dune 2, adoré, 9/10, la fin un peu rapide",
  "J'ai vu la moitié de la saison 1 de Shōgun, j'ai décroché, c'était la sortie hebdo",
  "Aide-moi à noter mes œuvres",
  "J'ai bien aimé, surtout les combats, mais un peu long",
];

(async () => {
  const db = await import("../lib/db");
  const { importSeed } = await import("../lib/seedData");
  const { discuter } = await import("../lib/chat");
  const { appliquerPatch } = await import("../lib/journalOps");
  const uid = db.createUser("simulation", "x");
  importSeed(uid);

  const fil: { role: "user" | "assistant"; content: string }[] = [];
  let cout = 0;
  for (const m of MESSAGES) {
    fil.push({ role: "user", content: m });
    const t0 = Date.now();
    const r = await discuter(uid, fil);
    cout += r.usage.cout_usd;
    console.log(`\n> ${m}\n< ${r.reponse}  (${((Date.now() - t0) / 1000).toFixed(1)} s, ${r.usage.cout_usd.toFixed(4)} $)`);
    for (const a of r.actions) {
      console.log(`  [carte] ${a.op} ${a.titre} → ${a.resume}${a.tmdb_id ? ` (TMDB ${a.tmdb_media}:${a.tmdb_id})` : ""}`);
      appliquerPatch(uid, { ...a, statut: a.statut }, a.op === "modifier" ? a.journal_id : null);
    }
    if (r.recommandation) console.log(`  [reco demandée] ${r.recommandation}`);
    fil.push({ role: "assistant", content: r.reponse + (r.actions.length ? `\n[Proposé : ${r.actions.map((a) => `${a.resume} (validé)`).join(" ; ")}]` : "") });
  }
  console.log(`\nCoût de l'échange (${MESSAGES.length} messages) : ${cout.toFixed(4)} $`);
  for (const e of db.listJournal(uid).filter((x) => /dune|sh[oō]gun/i.test(x.titre))) {
    console.log(`Journal : ${e.titre} · ${e.statut} · ${e.note ?? "-"}/10 · ${e.progression ?? ""} · motif ${e.motif_arret ?? "-"} · plu ${e.plu ?? "-"} · déplu ${e.deplu ?? "-"}`);
  }
  db.getDb().close();
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
