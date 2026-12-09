// Base SQLite intégrée à Node (node:sqlite) : rien à compiler, marche sous Windows, macOS et Linux.
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { normalize } from "./guardrails";
import { cleanPrefs } from "./prefs";
import { MOTIFS_ARRET, PREFS_VIDES, type JournalEntry, type JournalInput, type Profile } from "./types";

export const DB_PATH = process.env.DB_PATH ?? path.join(process.cwd(), "data", "conseiller.db");

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pass_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS journal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      categorie TEXT NOT NULL CHECK (categorie IN ('film','serie','livre')),
      titre TEXT NOT NULL,
      type TEXT,
      statut TEXT NOT NULL,
      progression TEXT,
      note REAL,
      plu TEXT,
      deplu TEXT,
      possede INTEGER NOT NULL DEFAULT 0,
      support TEXT,
      possede_detail TEXT,
      tmdb_id INTEGER,
      tmdb_media TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS journal_user ON journal(user_id);
    CREATE TABLE IF NOT EXISTS profile (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      texte TEXT NOT NULL,
      plateformes TEXT NOT NULL DEFAULT '[]',
      langue TEXT NOT NULL DEFAULT 'indifférent'
    );
    CREATE TABLE IF NOT EXISTS reco_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      envie TEXT NOT NULL,
      resultat TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS duels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      axe TEXT NOT NULL DEFAULT '',
      a TEXT NOT NULL,
      b TEXT NOT NULL,
      choix TEXT,
      vu_a INTEGER,
      vu_b INTEGER,
      repondu_at TEXT
    );
    CREATE TABLE IF NOT EXISTS reco_suivi (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cle TEXT NOT NULL,
      etat TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, cle)
    );
    -- Versions du journal (sauvegarde automatique avant chaque modification, pour « Annuler »).
    CREATE TABLE IF NOT EXISTS journal_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      raison TEXT NOT NULL,
      nb INTEGER NOT NULL,
      contenu TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS journal_versions_user ON journal_versions(user_id, id);
    -- Recos refusées avec une raison (« pas le mood », « trop lent »…) : le conseiller en tient compte.
    CREATE TABLE IF NOT EXISTS reco_refus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      cle TEXT NOT NULL,
      categorie TEXT NOT NULL,
      titre TEXT NOT NULL,
      sous_genres TEXT NOT NULL DEFAULT '[]',
      raison TEXT NOT NULL,
      phrase TEXT
    );
    CREATE INDEX IF NOT EXISTS reco_refus_user ON reco_refus(user_id, id);
    -- Lien public de la liste d'envies (idées cadeaux).
    CREATE TABLE IF NOT EXISTS partages (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  // Colonnes ajoutées après coup : rattachement TMDB du journal (saga + « déjà cherché »).
  const cols = (db.prepare("PRAGMA table_info(journal)").all() as unknown as { name: string }[]).map((c) => c.name);
  if (!cols.includes("tmdb_collection")) db.exec("ALTER TABLE journal ADD COLUMN tmdb_collection INTEGER");
  if (!cols.includes("motif_arret")) db.exec("ALTER TABLE journal ADD COLUMN motif_arret TEXT");
  if (!cols.includes("tmdb_checked")) db.exec("ALTER TABLE journal ADD COLUMN tmdb_checked INTEGER NOT NULL DEFAULT 0");
  if (!cols.includes("cadeau")) db.exec("ALTER TABLE journal ADD COLUMN cadeau INTEGER NOT NULL DEFAULT 0");
  // Profil de goûts guidé (JSON), ajouté après coup.
  const colsProfil = (db.prepare("PRAGMA table_info(profile)").all() as unknown as { name: string }[]).map((c) => c.name);
  if (!colsProfil.includes("prefs")) db.exec("ALTER TABLE profile ADD COLUMN prefs TEXT");
  // Recos premium (Sonnet) ou éco (Haiku), pour le quota mensuel.
  const colsReco = (db.prepare("PRAGMA table_info(reco_history)").all() as unknown as { name: string }[]).map((c) => c.name);
  if (!colsReco.includes("premium")) {
    // Les recos d'avant le quota ne comptent pas : chacun démarre avec ses 3 recos premium.
    db.exec("ALTER TABLE reco_history ADD COLUMN premium INTEGER NOT NULL DEFAULT 0");
  }
  db.exec("PRAGMA foreign_keys = ON");
  return db;
}

// ---------- Comptes ----------

export function createUser(username: string, passHash: string): number {
  const d = getDb();
  const id = Number(d.prepare("INSERT INTO users (username, pass_hash) VALUES (?, ?)").run(username, passHash).lastInsertRowid);
  d.prepare("INSERT INTO profile (user_id, texte) VALUES (?, ?)").run(id, PROFIL_VIDE);
  return id;
}

export function findUser(username: string): { id: number; username: string; pass_hash: string } | undefined {
  // Pseudo exact d'abord, puis sans tenir compte des majuscules (« kuru » retrouve « Kuru »).
  const d = getDb();
  type U = { id: number; username: string; pass_hash: string };
  return (d.prepare("SELECT id, username, pass_hash FROM users WHERE username = ?").get(username) ??
    d.prepare("SELECT id, username, pass_hash FROM users WHERE username = ? COLLATE NOCASE ORDER BY id LIMIT 1").get(username)) as U | undefined;
}

export function getUsername(id: number): string | null {
  const r = getDb().prepare("SELECT username FROM users WHERE id = ?").get(id) as unknown as { username: string } | undefined;
  return r?.username ?? null;
}

const PROFIL_VIDE = `Décris ici tes goûts en quelques lignes : tes films, séries et lectures préférés, les personnages qui t'ont marqué, ce qui ne marche pas sur toi, et ton rythme (binge, un épisode de temps en temps, lecture ou pas).`;

// ---------- Journal ----------

interface JournalRow extends Omit<JournalEntry, "possede" | "tmdb_checked" | "cadeau"> {
  possede: number;
  tmdb_checked: number;
  cadeau: number;
}

const toEntry = (r: JournalRow): JournalEntry => ({ ...r, possede: r.possede === 1, tmdb_checked: r.tmdb_checked === 1, cadeau: r.cadeau === 1 });

export function listJournal(userId: number): JournalEntry[] {
  const rows = getDb()
    .prepare(
      `SELECT id, categorie, titre, type, statut, progression, motif_arret, note, plu, deplu, possede, support, possede_detail, tmdb_id, tmdb_media,
              tmdb_collection, tmdb_checked, cadeau
       FROM journal WHERE user_id = ? ORDER BY categorie, id`,
    )
    .all(userId) as unknown as JournalRow[];
  return rows.map(toEntry);
}

const COLS = ["categorie", "titre", "type", "statut", "progression", "motif_arret", "note", "plu", "deplu", "possede", "support", "possede_detail", "tmdb_id", "tmdb_media", "cadeau"] as const;

function values(e: Partial<JournalInput>): SQLInputValue[] {
  return COLS.map((c) => {
    const v = e[c];
    if (c === "possede" || c === "cadeau") return v ? 1 : 0;
    if (c === "motif_arret") return typeof v === "string" && v in MOTIFS_ARRET ? v : null;
    if (v === undefined || v === "" || typeof v === "boolean") return null;
    return v;
  });
}

export function addJournal(userId: number, e: JournalInput): number {
  sauvegardeAuto(userId, `Ajout de « ${e.titre} »`);
  const res = getDb()
    .prepare(`INSERT INTO journal (user_id, ${COLS.join(", ")}) VALUES (?, ${COLS.map(() => "?").join(", ")})`)
    .run(userId, ...values(e));
  return Number(res.lastInsertRowid);
}

export function updateJournal(userId: number, id: number, e: JournalInput) {
  const d = getDb();
  const old = d.prepare("SELECT titre, categorie, cadeau FROM journal WHERE id = ? AND user_id = ?").get(id, userId) as
    | { titre: string; categorie: string; cadeau: number }
    | undefined;
  if (!old) return;
  sauvegardeAuto(userId, `Modification de « ${old.titre} »`);
  // Titre ou catégorie changés : on oublie l'ancien rattachement TMDB, il sera recherché à nouveau.
  const relier = old.titre !== e.titre || old.categorie !== e.categorie;
  // « Idée cadeau » non transmise (retour rapide, discussion…) : on garde la valeur actuelle.
  const avecCadeau = { ...e, cadeau: e.cadeau ?? old.cadeau === 1 };
  const input = relier ? { ...avecCadeau, tmdb_id: null, tmdb_media: null } : avecCadeau;
  d.prepare(`UPDATE journal SET ${COLS.map((c) => `${c} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ? AND user_id = ?`).run(
    ...values(input),
    id,
    userId,
  );
  if (relier) d.prepare("UPDATE journal SET tmdb_collection = NULL, tmdb_checked = 0 WHERE id = ?").run(id);
}

// Du statut le plus « avancé » au moins avancé : c'est lui qu'on garde en cas de doublon.
const RANG_STATUT: Record<string, number> = { Vu: 6, Lu: 6, Abandonné: 5, "En cours": 4, "À reprendre": 3, "À voir / lire": 1 };

/** Même œuvre : même fiche TMDB, sinon même titre (normalisé) dans la même catégorie. */
function cleDoublon(e: JournalEntry): string {
  if (e.tmdb_id && e.tmdb_media) return `${e.tmdb_media}:${e.tmdb_id}`;
  // L'année entre parenthèses compte : « Dune (1984) » et « Dune (2021) » ne sont pas la même œuvre.
  return `${e.categorie}:${normalize(e.titre)}:${e.titre.match(/\b(19|20)\d{2}\b/)?.[0] ?? ""}`;
}

/**
 * Fusionne les doublons du journal sans rien perdre : on garde l'entrée au statut le plus avancé
 * (la plus ancienne à égalité) et on y complète ce qui manque (avis, note la plus haute, possession…).
 * Renvoie une ligne lisible par fusion faite.
 */
export function dedupeJournal(userId: number): string[] {
  const groupes = new Map<string, JournalEntry[]>();
  for (const e of listJournal(userId)) {
    const k = cleDoublon(e);
    groupes.set(k, [...(groupes.get(k) ?? []), e]);
  }
  const fusions: string[] = [];
  const d = getDb();
  for (const g of groupes.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => (RANG_STATUT[b.statut] ?? 0) - (RANG_STATUT[a.statut] ?? 0) || a.id - b.id);
    const [garde, ...autres] = g;
    const m: JournalEntry = { ...garde };
    const joindre = (x: string | null, y: string | null) =>
      [x, y].filter((v): v is string => Boolean(v?.trim())).filter((v, i, arr) => arr.indexOf(v) === i).join(" ; ") || null;
    for (const o of autres) {
      m.type ??= o.type;
      m.progression ??= o.progression;
      m.motif_arret ??= o.motif_arret;
      m.note = m.note === null ? o.note : o.note === null ? m.note : Math.max(m.note, o.note);
      m.plu = joindre(m.plu, o.plu);
      m.deplu = joindre(m.deplu, o.deplu);
      m.possede ||= o.possede;
      m.support ??= o.support;
      m.possede_detail ??= o.possede_detail;
      m.tmdb_id ??= o.tmdb_id;
      m.tmdb_media ??= o.tmdb_media;
      m.tmdb_collection ??= o.tmdb_collection;
      m.cadeau ||= o.cadeau;
    }
    sauvegardeAuto(userId, "Fusion de doublons");
    d.exec("BEGIN");
    try {
      d.prepare(`UPDATE journal SET ${COLS.map((c) => `${c} = ?`).join(", ")}, tmdb_collection = ?, updated_at = datetime('now') WHERE id = ?`).run(
        ...values(m),
        m.tmdb_collection ?? null,
        garde.id,
      );
      for (const o of autres) d.prepare("DELETE FROM journal WHERE id = ? AND user_id = ?").run(o.id, userId);
      d.exec("COMMIT");
    } catch (err) {
      d.exec("ROLLBACK");
      throw err;
    }
    fusions.push(`${garde.titre} (${garde.statut}) ← ${autres.map((o) => `${o.titre} (${o.statut})`).join(", ")}`);
  }
  return fusions;
}

/** Entrées films et séries pas encore rattachées à TMDB. */
export function journalToLink(userId: number): JournalEntry[] {
  return listJournal(userId).filter((e) => e.categorie !== "livre" && !e.tmdb_checked);
}

export function setJournalTmdb(id: number, link: { tmdb_id: number | null; tmdb_media: "movie" | "tv" | null; tmdb_collection: number | null }) {
  getDb()
    .prepare("UPDATE journal SET tmdb_id = ?, tmdb_media = ?, tmdb_collection = ?, tmdb_checked = 1 WHERE id = ?")
    .run(link.tmdb_id, link.tmdb_media, link.tmdb_collection, id);
}

/** Titres des recommandations montrées lors des dernières demandes (pour ne pas tourner en boucle). */
export function recentRecoTitles(userId: number, demandes = 5): string[] {
  const rows = getDb()
    .prepare("SELECT resultat FROM reco_history WHERE user_id = ? ORDER BY id DESC LIMIT ?")
    .all(userId, demandes) as unknown as { resultat: string }[];
  const titres = new Set<string>();
  for (const r of rows) {
    try {
      for (const x of (JSON.parse(r.resultat) as { recommandations?: { titre_vf: string }[] }).recommandations ?? []) titres.add(x.titre_vf);
    } catch {
      // ligne illisible : on l'ignore
    }
  }
  return [...titres];
}

export function deleteJournal(userId: number, id: number) {
  const d = getDb();
  const old = d.prepare("SELECT titre FROM journal WHERE id = ? AND user_id = ?").get(id, userId) as { titre: string } | undefined;
  if (!old) return;
  sauvegardeAuto(userId, `Suppression de « ${old.titre} »`);
  d.prepare("DELETE FROM journal WHERE id = ? AND user_id = ?").run(id, userId);
}

// ---------- Versions du journal (« Annuler ») ----------
//
// Avant chaque modification, on garde une copie complète du journal de la personne.
// Plusieurs écritures rapprochées (un import, un retour rapide qui ajoute puis fusionne…)
// ne font qu'une version : celle d'avant la première écriture.

/** Durée pendant laquelle des écritures successives comptent comme une seule modification. */
const FENETRE_MS = 5000;
/** Versions gardées par personne. */
export const VERSIONS_GARDEES = 30;
const derniereVersion = new Map<number, number>();

export interface VersionJournal {
  id: number;
  created_at: string;
  raison: string;
  nb: number;
}

function colonnesJournal(d: DatabaseSync): string[] {
  return (d.prepare("PRAGMA table_info(journal)").all() as unknown as { name: string }[]).map((c) => c.name).filter((c) => c !== "user_id");
}

/**
 * Enregistre une version du journal tel qu'il est maintenant.
 * Sans `force`, ne fait rien si une version vient d'être prise (même modification).
 * Ne crée pas de doublon si le journal n'a pas changé depuis la dernière version.
 */
export function sauvegarderJournal(userId: number, raison: string, force = false): number | null {
  const maintenant = Date.now();
  if (!force && maintenant - (derniereVersion.get(userId) ?? 0) < FENETRE_MS) return null;
  derniereVersion.set(userId, maintenant);
  const d = getDb();
  const cols = colonnesJournal(d);
  const rows = d.prepare(`SELECT ${cols.join(", ")} FROM journal WHERE user_id = ? ORDER BY id`).all(userId);
  const contenu = JSON.stringify(rows);
  const derniere = d.prepare("SELECT contenu FROM journal_versions WHERE user_id = ? ORDER BY id DESC LIMIT 1").get(userId) as
    | { contenu: string }
    | undefined;
  if (derniere?.contenu === contenu) return null;
  const id = Number(
    d.prepare("INSERT INTO journal_versions (user_id, raison, nb, contenu) VALUES (?, ?, ?, ?)").run(userId, raison.slice(0, 200), rows.length, contenu)
      .lastInsertRowid,
  );
  d.prepare(
    "DELETE FROM journal_versions WHERE user_id = ? AND id NOT IN (SELECT id FROM journal_versions WHERE user_id = ? ORDER BY id DESC LIMIT ?)",
  ).run(userId, userId, VERSIONS_GARDEES);
  return id;
}

const sauvegardeAuto = (userId: number, raison: string) => sauvegarderJournal(userId, raison);

/** Les versions disponibles, la plus récente d'abord. */
export function listVersions(userId: number): VersionJournal[] {
  return getDb()
    .prepare("SELECT id, created_at, raison, nb FROM journal_versions WHERE user_id = ? ORDER BY id DESC")
    .all(userId) as unknown as VersionJournal[];
}

/**
 * Remet le journal dans l'état d'une version. L'état actuel est d'abord gardé
 * (« Avant retour en arrière ») : on peut donc toujours revenir sur un retour en arrière.
 */
export function restaurerVersion(userId: number, versionId: number): number | null {
  const d = getDb();
  const v = d.prepare("SELECT contenu, created_at FROM journal_versions WHERE id = ? AND user_id = ?").get(versionId, userId) as
    | { contenu: string; created_at: string }
    | undefined;
  if (!v) return null;
  const rows = JSON.parse(v.contenu) as Record<string, SQLInputValue>[];
  sauvegarderJournal(userId, "Retour en arrière", true);
  const cols = colonnesJournal(d);
  d.exec("BEGIN");
  try {
    d.prepare("DELETE FROM journal WHERE user_id = ?").run(userId);
    for (const r of rows) {
      const presentes = cols.filter((c) => c in r);
      d.prepare(`INSERT INTO journal (user_id, ${presentes.join(", ")}) VALUES (?, ${presentes.map(() => "?").join(", ")})`).run(
        userId,
        ...presentes.map((c) => r[c] ?? null),
      );
    }
    d.exec("COMMIT");
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
  // La prochaine modification repart sur une nouvelle version.
  derniereVersion.delete(userId);
  return rows.length;
}

// ---------- Profil ----------

export function getProfile(userId: number): Profile {
  const r = getDb().prepare("SELECT texte, plateformes, langue, prefs FROM profile WHERE user_id = ?").get(userId) as
    | { texte: string; plateformes: string; langue: string; prefs: string | null }
    | undefined;
  if (!r) return { texte: PROFIL_VIDE, plateformes: [], langue: "indifférent", prefs: { ...PREFS_VIDES } };
  let prefs: unknown = null;
  try {
    prefs = r.prefs ? JSON.parse(r.prefs) : null;
  } catch {
    // préférences illisibles : on repart de zéro
  }
  return { texte: r.texte, plateformes: JSON.parse(r.plateformes), langue: r.langue, prefs: cleanPrefs(prefs) };
}

export function saveProfile(userId: number, p: Profile) {
  getDb()
    .prepare("INSERT OR REPLACE INTO profile (user_id, texte, plateformes, langue, prefs) VALUES (?, ?, ?, ?, ?)")
    .run(userId, p.texte, JSON.stringify(p.plateformes), p.langue, JSON.stringify(cleanPrefs(p.prefs)));
}

// ---------- Historique et quota ----------

export function logReco(userId: number, envie: string, resultat: unknown, premium = true) {
  getDb()
    .prepare("INSERT INTO reco_history (user_id, envie, resultat, premium) VALUES (?, ?, ?, ?)")
    .run(userId, envie, JSON.stringify(resultat), premium ? 1 : 0);
}

export function recosToday(userId: number): number {
  const r = getDb()
    .prepare("SELECT COUNT(*) AS n FROM reco_history WHERE user_id = ? AND created_at >= datetime('now', 'start of day')")
    .get(userId) as unknown as { n: number };
  return r.n;
}
