// Lecture et écriture de data/seed.json (profil + journal de départ).
// Sert au script `npm run seed`, au script `npm run export`, et à l'import automatique
// du journal à la création du compte en ligne (variable SEED_USERNAME).
import fs from "node:fs";
import path from "node:path";
import { getDb, getProfile, listJournal, sauvegarderJournal } from "./db";
import { cleanPrefs } from "./prefs";
import type { Profile } from "./types";

// categorie, titre, type, statut, progression, note, plu, deplu, possede, support, possede_detail, [tmdb_id, tmdb_media, motif_arret, cadeau]
type SeedRow = [
  string, string, string | null, string, string | null, number | null, string | null, string | null, boolean, string | null, string | null,
  (number | null)?, (string | null)?, (string | null)?, boolean?,
];

export const SEED_FILE = path.join(process.cwd(), "data", "seed.json");

/** Remplace le profil et le journal d'un compte par le contenu de data/seed.json. */
export function importSeed(userId: number, file = SEED_FILE): number {
  const d = getDb();
  const data = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as { profile: Profile; journal: SeedRow[] };
  sauvegarderJournal(userId, "Avant import du journal de départ", true);
  d.exec("BEGIN");
  try {
    d.prepare("DELETE FROM journal WHERE user_id = ?").run(userId);
    d.prepare("INSERT OR REPLACE INTO profile (user_id, texte, plateformes, langue, prefs) VALUES (?, ?, ?, ?, ?)").run(
      userId,
      data.profile.texte,
      JSON.stringify(data.profile.plateformes ?? []),
      data.profile.langue ?? "indifférent",
      JSON.stringify(cleanPrefs(data.profile.prefs)),
    );
    const ins = d.prepare(
      `INSERT INTO journal (user_id, categorie, titre, type, statut, progression, note, plu, deplu, possede, support, possede_detail, tmdb_id, tmdb_media, motif_arret, cadeau)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const r of data.journal) ins.run(userId, r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8] ? 1 : 0, r[9], r[10], r[11] ?? null, r[12] ?? null, r[13] === "decroche" || r[13] === "pas_aime" ? r[13] : null, r[14] ? 1 : 0);
    d.exec("COMMIT");
    return data.journal.length;
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
}

/** Écrit le profil et le journal actuels d'un compte dans data/seed.json (une ligne par œuvre). */
export function exportSeed(userId: number, file = SEED_FILE): number {
  const p = getProfile(userId);
  const rows: SeedRow[] = listJournal(userId).map((e) => {
    const r: SeedRow = [
    e.categorie, e.titre, e.type, e.statut, e.progression, e.note, e.plu, e.deplu, e.possede, e.support, e.possede_detail, e.tmdb_id, e.tmdb_media,
    e.motif_arret ?? null,
    ];
    if (e.cadeau) r.push(true);
    return r;
  });
  const profile = JSON.stringify({ profile: p }, null, 2).slice(1, -1).trimEnd();
  fs.writeFileSync(/*turbopackIgnore: true*/ file, `{${profile},\n  "journal": [\n${rows.map((r) => "    " + JSON.stringify(r)).join(",\n")}\n  ]\n}\n`);
  return rows.length;
}
