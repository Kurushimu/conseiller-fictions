// Base SQLite intégrée à Node (node:sqlite) : rien à compiler, marche sous Windows, macOS et Linux.
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { JournalEntry, JournalInput, Profile } from "./types";

const DB_PATH = process.env.DB_PATH ?? path.join(process.cwd(), "data", "conseiller.db");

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
  `);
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
  return getDb().prepare("SELECT id, username, pass_hash FROM users WHERE username = ?").get(username) as
    | { id: number; username: string; pass_hash: string }
    | undefined;
}

export function getUsername(id: number): string | null {
  const r = getDb().prepare("SELECT username FROM users WHERE id = ?").get(id) as unknown as { username: string } | undefined;
  return r?.username ?? null;
}

const PROFIL_VIDE = `Décris ici tes goûts en quelques lignes : tes films, séries et lectures préférés, les personnages qui t'ont marqué, ce qui ne marche pas sur toi, et ton rythme (binge, un épisode de temps en temps, lecture ou pas).`;

// ---------- Journal ----------

interface JournalRow extends Omit<JournalEntry, "possede"> {
  possede: number;
}

const toEntry = (r: JournalRow): JournalEntry => ({ ...r, possede: r.possede === 1 });

export function listJournal(userId: number): JournalEntry[] {
  const rows = getDb()
    .prepare(
      `SELECT id, categorie, titre, type, statut, progression, note, plu, deplu, possede, support, possede_detail, tmdb_id, tmdb_media
       FROM journal WHERE user_id = ? ORDER BY categorie, id`,
    )
    .all(userId) as unknown as JournalRow[];
  return rows.map(toEntry);
}

const COLS = ["categorie", "titre", "type", "statut", "progression", "note", "plu", "deplu", "possede", "support", "possede_detail", "tmdb_id", "tmdb_media"] as const;

function values(e: Partial<JournalInput>): SQLInputValue[] {
  return COLS.map((c) => {
    const v = e[c];
    if (c === "possede") return v ? 1 : 0;
    if (v === undefined || v === "" || typeof v === "boolean") return null;
    return v;
  });
}

export function addJournal(userId: number, e: JournalInput): number {
  const res = getDb()
    .prepare(`INSERT INTO journal (user_id, ${COLS.join(", ")}) VALUES (?, ${COLS.map(() => "?").join(", ")})`)
    .run(userId, ...values(e));
  return Number(res.lastInsertRowid);
}

export function updateJournal(userId: number, id: number, e: JournalInput) {
  getDb()
    .prepare(`UPDATE journal SET ${COLS.map((c) => `${c} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ? AND user_id = ?`)
    .run(...values(e), id, userId);
}

export function deleteJournal(userId: number, id: number) {
  getDb().prepare("DELETE FROM journal WHERE id = ? AND user_id = ?").run(id, userId);
}

// ---------- Profil ----------

export function getProfile(userId: number): Profile {
  const r = getDb().prepare("SELECT texte, plateformes, langue FROM profile WHERE user_id = ?").get(userId) as
    | { texte: string; plateformes: string; langue: string }
    | undefined;
  if (!r) return { texte: PROFIL_VIDE, plateformes: [], langue: "indifférent" };
  return { texte: r.texte, plateformes: JSON.parse(r.plateformes), langue: r.langue };
}

export function saveProfile(userId: number, p: Profile) {
  getDb()
    .prepare("INSERT OR REPLACE INTO profile (user_id, texte, plateformes, langue) VALUES (?, ?, ?, ?)")
    .run(userId, p.texte, JSON.stringify(p.plateformes), p.langue);
}

// ---------- Historique et quota ----------

export function logReco(userId: number, envie: string, resultat: unknown) {
  getDb().prepare("INSERT INTO reco_history (user_id, envie, resultat) VALUES (?, ?, ?)").run(userId, envie, JSON.stringify(resultat));
}

export function recosToday(userId: number): number {
  const r = getDb()
    .prepare("SELECT COUNT(*) AS n FROM reco_history WHERE user_id = ? AND created_at >= datetime('now', 'start of day')")
    .get(userId) as unknown as { n: number };
  return r.n;
}
