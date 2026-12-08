// Mot de passe oublié, sans e-mail :
// 1) Code de récupération personnel : affiché une seule fois (à l'inscription ou depuis le Profil),
//    on n'en garde que l'empreinte. Pseudo + code + nouveau mot de passe → compte récupéré, nouveau code.
// 2) Lien de réinitialisation : un admin (ADMIN_RESETTERS) le génère pour un ami bloqué.
//    Usage unique, valable 24 h, on n'en garde que l'empreinte.
// Les essais ratés sont limités (par pseudo et par adresse IP) pour empêcher de deviner un code.
import crypto from "node:crypto";
import { getDb } from "./db";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sans 0/O, 1/I/L
const LIEN_HEURES = 24;
const FENETRE_MS = 15 * 60_000;
const MAX_PAR_PSEUDO = 5;
const MAX_PAR_IP = 20;

let pret = false;
function db() {
  const d = getDb();
  if (!pret) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS recup_code (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        code_hash TEXT NOT NULL,
        cree TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS recup_lien (
        jeton_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expire INTEGER NOT NULL,
        utilise INTEGER NOT NULL DEFAULT 0,
        par TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS recup_essai (cle TEXT NOT NULL, ts INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS recup_essai_cle ON recup_essai(cle, ts);
    `);
    pret = true;
  }
  return d;
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

function hacher(secret: string): string {
  const salt = crypto.randomBytes(16);
  return `${salt.toString("hex")}:${crypto.scryptSync(secret, salt, 32).toString("hex")}`;
}
function verifier(secret: string, stocke: string): boolean {
  const [s, h] = stocke.split(":");
  return crypto.timingSafeEqual(crypto.scryptSync(secret, Buffer.from(s, "hex"), 32), Buffer.from(h, "hex"));
}

/** Normalise ce que tape l'utilisateur : majuscules, sans espaces ni tirets. */
const normaliser = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

function nouveauCodeBrut(): string {
  const octets = crypto.randomBytes(16);
  return Array.from(octets, (b) => ALPHABET[b % ALPHABET.length]).join(""); // 16 caractères ≈ 79 bits
}
const formater = (c: string) => c.match(/.{1,4}/g)!.join("-");

function changerMotDePasse(userId: number, motDePasse: string) {
  db().prepare("UPDATE users SET pass_hash = ? WHERE id = ?").run(hacher(motDePasse), userId);
}

export function motDePasseValide(mdp: unknown): mdp is string {
  return typeof mdp === "string" && mdp.length >= 8;
}

/** Crée (ou remplace) le code de récupération du compte et le renvoie en clair, une seule fois. */
export function genererCode(userId: number): string {
  const brut = nouveauCodeBrut();
  db().prepare("INSERT OR REPLACE INTO recup_code (user_id, code_hash, cree) VALUES (?, ?, datetime('now'))").run(userId, hacher(brut));
  return formater(brut);
}

export function etatCode(userId: number): { aCode: boolean; cree: string | null } {
  const r = db().prepare("SELECT cree FROM recup_code WHERE user_id = ?").get(userId) as { cree: string } | undefined;
  return { aCode: !!r, cree: r?.cree ?? null };
}

// --- Limite des essais ratés ---
function tropDEssais(cles: [string, number][]): boolean {
  const d = db();
  const depuis = Date.now() - FENETRE_MS;
  d.prepare("DELETE FROM recup_essai WHERE ts < ?").run(depuis);
  return cles.some(([cle, max]) => (d.prepare("SELECT COUNT(*) AS n FROM recup_essai WHERE cle = ? AND ts >= ?").get(cle, depuis) as { n: number }).n >= max);
}
function noterEchec(cles: string[]) {
  const st = db().prepare("INSERT INTO recup_essai (cle, ts) VALUES (?, ?)");
  for (const c of cles) st.run(c, Date.now());
}

export type Resultat = { ok: true; userId: number; username: string; code: string } | { ok: false; erreur: string; statut: number };

const TROP = { ok: false, erreur: "Trop d'essais. Réessaie dans 15 minutes.", statut: 429 } as const;

/** Pseudo + code de récupération + nouveau mot de passe. Renvoie un nouveau code (l'ancien ne marche plus). */
export function recupererParCode(username: string, code: string, motDePasse: string, ip: string): Resultat {
  const clePseudo = `pseudo:${username.toLowerCase()}`;
  const cleIp = `ip:${ip}`;
  if (tropDEssais([[clePseudo, MAX_PAR_PSEUDO], [cleIp, MAX_PAR_IP]])) return TROP;
  const d = db();
  const u = d.prepare("SELECT id, username FROM users WHERE username = ? COLLATE NOCASE").get(username) as { id: number; username: string } | undefined;
  const r = u ? (d.prepare("SELECT code_hash FROM recup_code WHERE user_id = ?").get(u.id) as { code_hash: string } | undefined) : undefined;
  const brut = normaliser(code);
  if (!u || !r || brut.length !== 16 || !verifier(brut, r.code_hash)) {
    noterEchec([clePseudo, cleIp]);
    return { ok: false, erreur: "Pseudo ou code de récupération incorrect.", statut: 401 };
  }
  changerMotDePasse(u.id, motDePasse);
  return { ok: true, userId: u.id, username: u.username, code: genererCode(u.id) };
}

// --- Liens générés par un admin ---
export function estAdminReset(username: string): boolean {
  // Par défaut (variable absente) : le compte propriétaire désigné par SEED_USERNAME.
  return (process.env.ADMIN_RESETTERS ?? process.env.SEED_USERNAME ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .includes(username.toLowerCase());
}

/** Crée un lien à usage unique pour `cible`. Renvoie le jeton en clair (à mettre dans l'URL). */
export function creerLien(admin: string, cible: string): { jeton: string; username: string; expire: number } | null {
  const d = db();
  const u = d.prepare("SELECT id, username FROM users WHERE username = ? COLLATE NOCASE").get(cible) as { id: number; username: string } | undefined;
  if (!u) return null;
  const jeton = crypto.randomBytes(24).toString("base64url");
  const expire = Date.now() + LIEN_HEURES * 3600_000;
  // Un seul lien actif par compte : l'ancien est annulé.
  d.prepare("DELETE FROM recup_lien WHERE user_id = ?").run(u.id);
  d.prepare("INSERT INTO recup_lien (jeton_hash, user_id, expire, par) VALUES (?, ?, ?, ?)").run(sha(jeton), u.id, expire, admin);
  return { jeton, username: u.username, expire };
}

function lienValide(jeton: string) {
  if (typeof jeton !== "string" || jeton.length < 20) return undefined;
  const r = db()
    .prepare("SELECT l.user_id, l.expire, l.utilise, u.username FROM recup_lien l JOIN users u ON u.id = l.user_id WHERE l.jeton_hash = ?")
    .get(sha(jeton)) as { user_id: number; expire: number; utilise: number; username: string } | undefined;
  return r && !r.utilise && r.expire > Date.now() ? r : undefined;
}

/** Pour afficher la page : à qui est ce lien, s'il est encore valable. */
export function infoLien(jeton: string): { username: string } | null {
  const r = lienValide(jeton);
  return r ? { username: r.username } : null;
}

export function utiliserLien(jeton: string, motDePasse: string, ip: string): Resultat {
  const cleIp = `ip:${ip}`;
  if (tropDEssais([[cleIp, MAX_PAR_IP]])) return TROP;
  const r = lienValide(jeton);
  if (!r) {
    noterEchec([cleIp]);
    return { ok: false, erreur: "Ce lien n'est plus valable (déjà utilisé ou expiré). Demande-en un nouveau.", statut: 410 };
  }
  db().prepare("UPDATE recup_lien SET utilise = 1 WHERE jeton_hash = ?").run(sha(jeton));
  changerMotDePasse(r.user_id, motDePasse);
  return { ok: true, userId: r.user_id, username: r.username, code: genererCode(r.user_id) };
}

/** Adresse du client derrière le proxy Railway. */
export function ipDe(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}
