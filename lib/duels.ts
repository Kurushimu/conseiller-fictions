// « Affiner mes goûts », en deux temps :
// 1. Tri rapide : une affiche à la fois (Vu 👍😐👎 / Vu en partie / Pas vu, ça me tente / Pas vu, bof).
// 2. Duels « Tu préfères… ? » seulement entre œuvres vues et aimées, pour classer les références.
// Haiku choisit les œuvres à trier et les paires à départager selon les réponses précédentes.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getDb, getProfile, listJournal, saveProfile } from "./db";
import { sameTitle } from "./guardrails";
import { annulerPatch, appliquerPatchAnnulable, type Annulation, type Patch } from "./journalOps";
import { findBook } from "./openlibrary";
import { clesPermises, decrirePerimetre, normaliserType, noteSur10, oeuvrePermise, TOUS_SOUS_GENRES } from "./prefs";
import { MARQUEUR_REFS } from "./references";
import { renderUserContext } from "./prompt";
import { coutAppel } from "./recommend";
import { findTitle, posterOf, tmdbConfigured } from "./tmdb";
import type { Categorie, JournalEntry } from "./types";

export const MODELE_DUELS = "claude-haiku-5-5";
export const PALIER = 25; // le profil se met à jour toutes les 25 réponses
const LOT_TRI = 10;
const LOT_DUELS = 4;
const DUEL_TOUS_LES = 4; // un duel toutes les 4 réponses, dès qu'il y a assez d'œuvres aimées

export interface Oeuvre {
  titre: string;
  titre_vo: string;
  annee: number | null;
  media: "movie" | "tv" | null; // null : livre
  categorie: Categorie;
  tmdb_id: number | null;
  poster: string | null;
  journal_id?: number | null; // duels : l'entrée du journal
  /** Sous-catégorie (Live action, Animation, Manga…) ; absente sur les anciennes affiches. */
  type?: string | null;
}

export type ReponseTri = "vu_aime" | "vu_moyen" | "vu_pas_aime" | "reprendre" | "drop_decroche" | "drop_pas_aime" | "tente" | "bof";
export const REPONSES_TRI: ReponseTri[] = ["vu_aime", "vu_moyen", "vu_pas_aime", "reprendre", "drop_decroche", "drop_pas_aime", "tente", "bof"];
export type Mode = "tri" | "duels" | "melange";
export const MODES: Mode[] = ["tri", "duels", "melange"];
export type ChoixDuel = "a" | "b" | "deux";
export const CHOIX_DUEL: ChoixDuel[] = ["a", "b", "deux"];

export type Prochain =
  | { type: "tri"; id: number; axe: string; oeuvre: Oeuvre }
  | { type: "duel"; id: number; axe: string; a: Oeuvre; b: Oeuvre }
  | null;

// ---------- Stockage ----------

function migrer() {
  const d = getDb();
  d.exec(`CREATE TABLE IF NOT EXISTS tri (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    axe TEXT NOT NULL DEFAULT '',
    oeuvre TEXT NOT NULL,
    reponse TEXT,
    repondu_at TEXT
  )`);
  // Ce qu'il faut défaire dans le journal si la réponse de tri est corrigée.
  const colsTri = (d.prepare("PRAGMA table_info(tri)").all() as unknown as { name: string }[]).map((c) => c.name);
  if (!colsTri.includes("annulation")) d.exec("ALTER TABLE tri ADD COLUMN annulation TEXT");
  // Ancienne version des duels (œuvres hors journal) : on oublie celles pas encore jouées.
  d.exec(`DELETE FROM duels WHERE choix IS NULL AND a NOT LIKE '%"journal_id":%'`);
}
let migre = false;
const db = () => {
  if (!migre) {
    migrer();
    migre = true;
  }
  return getDb();
};

interface LigneTri {
  id: number;
  axe: string;
  oeuvre: string;
  reponse: ReponseTri | null;
}
interface LigneDuel {
  id: number;
  axe: string;
  a: string;
  b: string;
  choix: string | null;
}
const tris = (u: number) => db().prepare("SELECT id, axe, oeuvre, reponse FROM tri WHERE user_id = ? ORDER BY id").all(u) as unknown as LigneTri[];
const duels = (u: number) => db().prepare("SELECT id, axe, a, b, choix FROM duels WHERE user_id = ? ORDER BY id").all(u) as unknown as LigneDuel[];

/** Œuvres vues et aimées : la matière des duels. */
function aimees(journal: JournalEntry[], permis: string[]): JournalEntry[] {
  return journal.filter((e) => oeuvrePermise(permis, e.categorie, e.type) && (e.statut === "Vu" || e.statut === "Lu") && ((e.note ?? 0) >= 7 || (e.note === null && !!e.plu && !e.deplu)));
}

export function etat(userId: number, focus: string[] = []) {
  const t = tris(userId);
  const d = duels(userId);
  const triFaits = t.filter((x) => x.reponse).length;
  const duelsFaits = d.filter((x) => x.choix && x.choix !== "passe").length;
  const repondus = triFaits + duelsFaits;
  // Pas de fin : un palier de 25 réponses après l'autre.
  const prochainPalier = (Math.floor(repondus / PALIER) + 1) * PALIER;
  return {
    repondus,
    palier: PALIER,
    prochainPalier,
    tri: triFaits,
    duels: duelsFaits,
    duelsPossibles: aimees(listJournal(userId), perim(userId, focus)).length >= 4,
    peutCorriger: peutCorriger(userId),
  };
}

const voeuvre = (s: string) => JSON.parse(s) as Oeuvre;
/** Ce qu'il a coché dans son profil (« famille:type »), resserré par le filtre temporaire de la session. */
const perim = (userId: number, focus: string[] = []) => clesPermises(getProfile(userId).prefs, focus);
const permiseO = (permis: string[], o: Oeuvre) => oeuvrePermise(permis, o.categorie, o.type ?? null);
// Une affiche ou un duel préparé avant qu'il décoche une famille reste en base sans être montré.
function trisEnAttente(userId: number, focus: string[] = []) {
  const permis = perim(userId, focus);
  return tris(userId).filter((x) => !x.reponse && permiseO(permis, voeuvre(x.oeuvre)));
}
function duelsEnAttente(userId: number, focus: string[] = []) {
  const permis = perim(userId, focus);
  return duels(userId).filter((x) => !x.choix && permiseO(permis, voeuvre(x.a)) && permiseO(permis, voeuvre(x.b)));
}

/** La prochaine question selon le mode (en mélange : un duel toutes les 4 réponses s'il y en a un de prêt). */
export function prochain(userId: number, mode: Mode = "melange", focus: string[] = []): Prochain {
  const { repondus } = etat(userId, focus);
  // Une affiche ou un duel préparé avant qu'il décoche une famille attend sans être montré.
  const [triEnAttente] = trisEnAttente(userId, focus);
  const [duelEnAttente] = duelsEnAttente(userId, focus);
  const tourDuel = repondus % DUEL_TOUS_LES === DUEL_TOUS_LES - 1;
  const tri: Prochain = triEnAttente ? { type: "tri", id: triEnAttente.id, axe: triEnAttente.axe, oeuvre: voeuvre(triEnAttente.oeuvre) } : null;
  const duel: Prochain = duelEnAttente
    ? { type: "duel", id: duelEnAttente.id, axe: duelEnAttente.axe, a: voeuvre(duelEnAttente.a), b: voeuvre(duelEnAttente.b) }
    : null;
  if (mode === "tri") return tri;
  if (mode === "duels") return duel;
  return duel && (tourDuel || !tri) ? duel : tri;
}

// ---------- Haiku ----------

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

export interface Usage {
  cout_usd: number;
  input: number;
  output: number;
}
const usageDe = (u: Anthropic.Beta.BetaUsage): Usage => ({
  cout_usd: coutAppel(MODELE_DUELS, u) ?? 0,
  input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
  output: u.output_tokens,
});
const ZERO: Usage = { cout_usd: 0, input: 0, output: 0 };
const ajoute = (a: Usage, b: Usage): Usage => ({ cout_usd: a.cout_usd + b.cout_usd, input: a.input + b.input, output: a.output + b.output });

const fmt = (o: Oeuvre) => `${o.titre}${o.titre_vo && o.titre_vo !== o.titre ? ` / ${o.titre_vo}` : ""}${o.annee ? ` (${o.annee})` : ""}`;
const LIBELLE_TRI: Record<ReponseTri, string> = {
  vu_aime: "vu, aimé",
  vu_moyen: "vu, mitigé",
  vu_pas_aime: "vu, pas aimé",
  reprendre: "vu en partie, à reprendre (décroché sans rejet)",
  drop_decroche: "vu en partie, abandonné sans rejet",
  drop_pas_aime: "vu en partie, abandonné car pas aimé",
  tente: "pas vu, ça le tente",
  bof: "pas vu, ne le tente pas",
};

function historique(userId: number): string {
  const lignesTri = tris(userId)
    .filter((x) => x.reponse)
    .map((x) => `- [${x.axe}] ${fmt(voeuvre(x.oeuvre))} → ${LIBELLE_TRI[x.reponse!]}`);
  const lignesDuel = duels(userId)
    .filter((x) => x.choix)
    .map((x) => {
      const a = voeuvre(x.a);
      const b = voeuvre(x.b);
      const r = x.choix === "a" ? `préfère ${a.titre}` : x.choix === "b" ? `préfère ${b.titre}` : x.choix === "deux" ? "à égalité" : "sans avis";
      return `- [${x.axe}] ${fmt(a)} contre ${fmt(b)} → ${r}`;
    });
  return [
    "## Tri déjà fait",
    ...(lignesTri.length ? lignesTri : ["(rien encore)"]),
    "",
    "## Duels déjà joués",
    ...(lignesDuel.length ? lignesDuel : ["(rien encore)"]),
  ].join("\n");
}

const ROLE = `Tu animes « Affiner mes goûts » pour un utilisateur (films, séries, animés, livres, BD, manga).
Deux exercices :
1. TRI : tu proposes des œuvres une par une ; il dit s'il les a vues ou lues (et s'il a aimé), en partie, ou pas (tentantes ou non).
2. DUELS : entre deux œuvres qu'il a vues et aimées, il dit laquelle compte le plus pour lui.
Pour le tri :
- Œuvres assez connues pour qu'il ait de bonnes chances de les avoir vues, avec quelques pépites moins connues.
- Chaque œuvre teste un axe que tu nommes en quelques mots (sous-genre, ton, rythme, époque, format, type de héros).
- Pars de son profil, creuse là où ses réponses surprennent, explore les zones inconnues ; respecte les familles d'œuvres demandées.
- JAMAIS une œuvre de son journal ni une œuvre déjà triée. Titre français officiel, titre original, année.
Pour les duels : oppose deux œuvres comparables (même registre ou même axe) pour départager ce qui le touche vraiment.`;

const TriSchema = z.object({
  oeuvres: z.array(
    z.object({
      axe: z.string(),
      titre_vf: z.string(),
      titre_vo: z.string(),
      annee: z.number().int().nullable(),
      type: z.enum(["film", "serie", "livre"]),
      sous_type: z
        .string()
        .describe("Film : Live action ou Animation. Série : Live action, Animation japonaise, Animation américaine ou Dessin animé / autre animation. Livre : Roman, Comics, Manga, Manhwa ou BD franco-belge."),
      auteur: z.string().nullable().describe("Livres : auteur principal. null pour un film ou une série."),
    }),
  ),
});
const DuelsSchema = z.object({
  paires: z.array(z.object({ axe: z.string(), id_a: z.number().int(), id_b: z.number().int() })),
});

/** Ce qu'on demande à Haiku selon ce qu'il a coché (champs "type" et "sous_type" de chaque œuvre). */
function consignePerimetre(permis: string[]): string {
  const d = decrirePerimetre(permis);
  if (!d) return "Varie films, séries et lectures.";
  const familles = new Set(permis.map((k) => k.split(":")[0]));
  return `Uniquement des ${d} : il ne s'intéresse pas au reste.${familles.size > 1 || permis.length > 1 ? " Varie à l'intérieur de ce périmètre." : ""}`;
}

async function genererTri(userId: number, focus: string[]): Promise<Usage> {
  const journal = listJournal(userId);
  const permis = perim(userId, focus);
  const r = await getClient().beta.messages.parse({
    model: MODELE_DUELS,
    max_tokens: 6000,
    output_config: { effort: "low", format: betaZodOutputFormat(TriSchema) },
    system: [
      { type: "text", text: ROLE },
      { type: "text", text: renderUserContext(getProfile(userId), journal), cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: `${historique(userId)}\n\nPropose ${LOT_TRI} nouvelles œuvres à TRIER. ${consignePerimetre(permis)}` }],
  });
  const usage = usageDe(r.usage);
  console.log(`[affiner] lot tri : ${usage.input} entrée, ${usage.output} sortie, ${usage.cout_usd.toFixed(4)} $`);
  if (!r.parsed_output) return usage;

  const deja = tris(userId).map((x) => voeuvre(x.oeuvre));
  const cles = new Set<string>([
    ...journal.filter((e) => e.tmdb_id).map((e) => `${e.tmdb_media}:${e.tmdb_id}`),
    ...deja.filter((o) => o.tmdb_id).map((o) => `${o.media}:${o.tmdb_id}`),
  ]);
  const titres = [...journal.map((e) => e.titre), ...deja.flatMap((o) => [o.titre, o.titre_vo])];
  const insert = db().prepare("INSERT INTO tri (user_id, axe, oeuvre) VALUES (?, ?, ?)");
  const trouvees = await Promise.all(
    r.parsed_output.oeuvres.map(async (x) => {
      const type = normaliserType(x.type, x.sous_type);
      if (!oeuvrePermise(permis, x.type, type)) return null;
      if (x.type === "livre") {
        const base: Oeuvre = { titre: x.titre_vf || x.titre_vo, titre_vo: x.titre_vo, annee: x.annee, media: null, categorie: "livre", type, tmdb_id: null, poster: null };
        const f = await findBook([x.titre_vo, x.titre_vf], x.auteur).catch(() => null);
        return { axe: x.axe, o: f?.couverture ? { ...base, poster: f.couverture } : base };
      }
      const media = x.type === "film" ? "movie" : "tv";
      const base: Oeuvre = { titre: x.titre_vf || x.titre_vo, titre_vo: x.titre_vo, annee: x.annee, media, categorie: x.type, type, tmdb_id: null, poster: null };
      if (!tmdbConfigured()) return { axe: x.axe, o: base };
      const m = await findTitle(media, [x.titre_vo, x.titre_vf], x.annee).catch(() => null);
      return m ? { axe: x.axe, o: { ...base, tmdb_id: m.id, poster: m.poster, titre: m.titre || base.titre, annee: m.annee ?? base.annee } } : null;
    }),
  );
  for (const t of trouvees) {
    if (!t) continue;
    const { o } = t;
    if ((o.tmdb_id && cles.has(`${o.media}:${o.tmdb_id}`)) || titres.some((x) => sameTitle(x, o.titre) || sameTitle(x, o.titre_vo))) continue;
    insert.run(userId, t.axe.slice(0, 120), JSON.stringify(o));
    if (o.tmdb_id) cles.add(`${o.media}:${o.tmdb_id}`);
    titres.push(o.titre, o.titre_vo);
  }
  return usage;
}

const paireCle = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

async function genererDuels(userId: number, focus: string[]): Promise<Usage> {
  const pool = aimees(listJournal(userId), perim(userId, focus));
  if (pool.length < 4) return ZERO;
  const jouees = new Set(
    duels(userId).flatMap((x) => {
      const a = voeuvre(x.a).journal_id;
      const b = voeuvre(x.b).journal_id;
      return a && b ? [paireCle(a, b)] : [];
    }),
  );
  const liste = pool.map((e) => `#${e.id} [${e.categorie}] ${e.titre}${e.note !== null ? ` — ${e.note}/10` : ""}${e.plu ? ` — plu : ${e.plu}` : ""}`).join("\n");
  const r = await getClient().beta.messages.parse({
    model: MODELE_DUELS,
    max_tokens: 3000,
    output_config: { effort: "low", format: betaZodOutputFormat(DuelsSchema) },
    system: ROLE,
    messages: [
      {
        role: "user",
        content: `${historique(userId)}\n\n## Œuvres vues et aimées (utilise les #id)\n${liste}\n\nPropose ${LOT_DUELS} DUELS entre ces œuvres, jamais une paire déjà jouée.`,
      },
    ],
  });
  const usage = usageDe(r.usage);
  console.log(`[affiner] lot duels : ${usage.input} entrée, ${usage.output} sortie, ${usage.cout_usd.toFixed(4)} $`);
  if (!r.parsed_output) return usage;

  const versOeuvre = async (e: JournalEntry): Promise<Oeuvre> => ({
    titre: e.titre.replace(/\s*\((19|20)\d{2}\)\s*$/, ""),
    titre_vo: "",
    annee: Number(e.titre.match(/\((19|20)\d{2}\)/)?.[0].slice(1, 5)) || null,
    media: e.tmdb_media,
    categorie: e.categorie,
    tmdb_id: e.tmdb_id,
    poster: e.tmdb_id && e.tmdb_media ? await posterOf(e.tmdb_media, e.tmdb_id).catch(() => null) : null,
    journal_id: e.id,
    type: e.type,
  });
  const insert = db().prepare("INSERT INTO duels (user_id, axe, a, b) VALUES (?, ?, ?, ?)");
  for (const p of r.parsed_output.paires) {
    const a = pool.find((e) => e.id === p.id_a);
    const b = pool.find((e) => e.id === p.id_b);
    if (!a || !b || a.id === b.id || jouees.has(paireCle(a.id, b.id))) continue;
    jouees.add(paireCle(a.id, b.id));
    insert.run(userId, p.axe.slice(0, 120), JSON.stringify(await versOeuvre(a)), JSON.stringify(await versOeuvre(b)));
  }
  return usage;
}

const enCours = new Map<string, Promise<Usage>>();

/** Garde quelques affiches et un duel d'avance (génération en arrière-plan, une à la fois). */
export function remplir(userId: number, mode: Mode = "melange", focus: string[] = []): Promise<Usage> {
  const k = `${userId}|${[...focus].sort().join(",")}`;
  const deja = enCours.get(k);
  if (deja) return deja;
  const p = (async () => {
    let u = ZERO;
    // Tri : jusqu'à 3 lots si Haiku repropose des œuvres déjà connues (elles sont écartées).
    if (mode !== "duels") {
      for (let i = 0; i < 3 && trisEnAttente(userId, focus).length < 3; i++) u = ajoute(u, await genererTri(userId, focus));
    }
    if (mode !== "tri" && !duelsEnAttente(userId, focus).length && aimees(listJournal(userId), perim(userId, focus)).length >= 4) {
      for (let i = 0; i < 2 && !duelsEnAttente(userId, focus).length; i++) u = ajoute(u, await genererDuels(userId, focus));
    }
    return u;
  })().finally(() => enCours.delete(k));
  enCours.set(k, p);
  return p;
}

// ---------- Réponses ----------

/** Réponses « vu / lu » qui acceptent une note facultative en étoiles. */
export const REPONSES_NOTABLES: ReponseTri[] = ["vu_aime", "vu_moyen", "vu_pas_aime"];

/** Enregistre une réponse de tri ; l'œuvre part dans le journal avec le bon statut (et la note, s'il en a donné une). */
export function repondreTri(userId: number, id: number, reponse: ReponseTri, etoiles: number | null = null): boolean {
  const l = db().prepare("SELECT id, axe, oeuvre, reponse FROM tri WHERE id = ? AND user_id = ?").get(id, userId) as unknown as LigneTri | undefined;
  if (!l || l.reponse) return false;
  db().prepare("UPDATE tri SET reponse = ?, repondu_at = datetime('now'), annulation = NULL WHERE id = ?").run(reponse, id);
  if (reponse === "bof") return true;
  const o = voeuvre(l.oeuvre);
  const base = { categorie: o.categorie, titre: o.titre, annee: o.annee, tmdb_id: o.tmdb_id, tmdb_media: o.media, type: o.type ?? null };
  const fini = o.categorie === "livre" ? "Lu" : "Vu";
  const note = etoiles !== null && REPONSES_NOTABLES.includes(reponse) ? noteSur10(etoiles) : undefined;
  const patchs: Record<Exclude<ReponseTri, "bof">, Patch> = {
    vu_aime: { ...base, statut: fini, note, plu: "Aimé (tri rapide)" },
    vu_moyen: { ...base, statut: fini, note, deplu: "Avis mitigé (tri rapide)" },
    vu_pas_aime: { ...base, statut: fini, note, deplu: "Pas aimé (tri rapide)" },
    reprendre: { ...base, statut: "À reprendre", motif_arret: "decroche" },
    drop_decroche: { ...base, statut: "Abandonné", motif_arret: "decroche" },
    drop_pas_aime: { ...base, statut: "Abandonné", motif_arret: "pas_aime" },
    tente: { ...base, statut: "À voir / lire" },
  };
  const { annulation } = appliquerPatchAnnulable(userId, patchs[reponse]);
  db().prepare("UPDATE tri SET annulation = ? WHERE id = ?").run(JSON.stringify(annulation), id);
  return true;
}

export function repondreDuel(userId: number, id: number, choix: ChoixDuel): boolean {
  const res = db()
    .prepare("UPDATE duels SET choix = ?, repondu_at = datetime('now') WHERE id = ? AND user_id = ? AND choix IS NULL")
    .run(choix, id, userId);
  return Number(res.changes) > 0;
}

// ---------- Corriger le choix précédent ----------

/** Réponses des dernières 24 h, la plus récente d'abord (tri et duels mélangés). */
function dernieresReponses(userId: number) {
  return db()
    .prepare(
      `SELECT 'tri' AS type, id, repondu_at FROM tri WHERE user_id = ? AND reponse IS NOT NULL AND repondu_at >= datetime('now', '-1 day')
       UNION ALL
       SELECT 'duel' AS type, id, repondu_at FROM duels WHERE user_id = ? AND choix IS NOT NULL AND repondu_at >= datetime('now', '-1 day')
       ORDER BY repondu_at DESC, id DESC`,
    )
    .all(userId, userId) as unknown as { type: "tri" | "duel"; id: number; repondu_at: string }[];
}

export const peutCorriger = (userId: number) => dernieresReponses(userId).length > 0;

/**
 * Annule la dernière réponse (tri ou duel) et la repose : ce qu'elle avait ajouté ou changé dans
 * le journal est défait. On peut remonter plusieurs réponses en arrière (dans les dernières 24 h).
 */
export function corrigerDerniere(userId: number): Prochain {
  const [der] = dernieresReponses(userId);
  if (!der) return null;
  if (der.type === "duel") {
    db().prepare("UPDATE duels SET choix = NULL, repondu_at = NULL WHERE id = ? AND user_id = ?").run(der.id, userId);
    const l = db().prepare("SELECT id, axe, a, b FROM duels WHERE id = ?").get(der.id) as unknown as LigneDuel;
    return { type: "duel", id: l.id, axe: l.axe, a: voeuvre(l.a), b: voeuvre(l.b) };
  }
  const l = db().prepare("SELECT id, axe, oeuvre, annulation FROM tri WHERE id = ? AND user_id = ?").get(der.id, userId) as unknown as LigneTri & {
    annulation: string | null;
  };
  if (l.annulation) {
    try {
      annulerPatch(userId, JSON.parse(l.annulation) as Annulation);
    } catch (e) {
      console.warn("Correction du tri : journal non modifié", e);
    }
  }
  db().prepare("UPDATE tri SET reponse = NULL, repondu_at = NULL, annulation = NULL WHERE id = ?").run(der.id);
  return { type: "tri", id: l.id, axe: l.axe, oeuvre: voeuvre(l.oeuvre) };
}

// ---------- Synthèse ----------

const TOUS_GENRES = TOUS_SOUS_GENRES;
const SyntheseSchema = z.object({
  references: z.array(z.string()).describe("5 à 10 œuvres de référence, prises dans la liste fournie, de la plus importante à la moins importante"),
  aimes: z.array(z.string()).describe("sous-genres aimés, pris UNIQUEMENT dans la liste fournie"),
  evites: z.array(z.string()).describe("sous-genres à éviter, pris UNIQUEMENT dans la liste fournie"),
  resume: z.string().describe("2 phrases : ce que ses réponses révèlent de ses goûts"),
});
export const MARQUEUR = MARQUEUR_REFS;

/** Résume tri + duels et met à jour le profil (références classées + sous-genres), sans rien effacer. */
export async function synthese(userId: number): Promise<{ resume: string; usage: Usage }> {
  const profile = getProfile(userId);
  // Candidats aux références : œuvres aimées, classées par victoires en duel.
  const pool = aimees(listJournal(userId), perim(userId));
  const victoires = new Map<number, number>();
  for (const x of duels(userId)) {
    const a = voeuvre(x.a).journal_id ?? 0;
    const b = voeuvre(x.b).journal_id ?? 0;
    if (x.choix === "a" || x.choix === "deux") victoires.set(a, (victoires.get(a) ?? 0) + 1);
    if (x.choix === "b" || x.choix === "deux") victoires.set(b, (victoires.get(b) ?? 0) + 1);
  }
  const candidats = [...pool].sort((x, y) => (victoires.get(y.id) ?? 0) - (victoires.get(x.id) ?? 0) || (y.note ?? 0) - (x.note ?? 0));
  const liste = candidats.map((e) => `${e.titre} (victoires en duel : ${victoires.get(e.id) ?? 0})`);

  const r = await getClient().beta.messages.parse({
    model: MODELE_DUELS,
    max_tokens: 4000,
    output_config: { effort: "medium", format: betaZodOutputFormat(SyntheseSchema) },
    system: `Tu analyses les réponses de « Affiner mes goûts » pour mettre à jour un profil.
Sous-genres autorisés : ${TOUS_GENRES.join(", ")}.
Sois précis : préfère le sous-genre le plus fin qui colle (ex. « Grimdark » ou « Progression fantasy » plutôt que « Fantasy épique » par défaut).
Ne retiens un sous-genre que s'il ressort nettement de plusieurs réponses (notes en étoiles, aimé, pas aimé, tentant ou non, victoires en duel). Profil actuel : aimés = ${profile.prefs.aimes.join(", ") || "aucun"} ; à éviter = ${profile.prefs.evites.join(", ") || "aucun"}.${profile.prefs.retires.length ? ` Il a lui-même retiré ces sous-genres, ne les propose plus : ${profile.prefs.retires.join(", ")}.` : ""}`,
    messages: [
      {
        role: "user",
        content: `${historique(userId)}\n\n## Œuvres vues et aimées (références à prendre UNIQUEMENT ici, titres recopiés tels quels)\n${liste.join("\n")}`,
      },
    ],
  });
  const usage = usageDe(r.usage);
  const s = r.parsed_output;
  if (!s) throw new Error("Synthèse incomplète, réessaie.");

  const prefs = { ...profile.prefs };
  // Sans rien effacer, et sans remettre ce qu'il a retiré lui-même depuis son profil.
  const permis = (g: string) => TOUS_GENRES.includes(g) && !prefs.retires.includes(g);
  prefs.aimes = [...new Set([...prefs.aimes, ...s.aimes.filter((g) => permis(g) && !prefs.evites.includes(g))])];
  prefs.evites = [...new Set([...prefs.evites, ...s.evites.filter((g) => permis(g) && !prefs.aimes.includes(g))])];
  const refs = s.references.filter((x) => candidats.some((e) => sameTitle(e.titre, x))).slice(0, 10);
  const retenues = refs.length ? refs : candidats.slice(0, 8).map((e) => e.titre);
  const autres = prefs.references.split("\n").filter((x) => x.trim() && !x.startsWith(MARQUEUR) && !x.startsWith("Préférés en duel :"));
  prefs.references = [...autres, `${MARQUEUR} ${retenues.join(", ")}`].join("\n");
  saveProfile(userId, { ...profile, prefs });
  return { resume: s.resume, usage };
}
