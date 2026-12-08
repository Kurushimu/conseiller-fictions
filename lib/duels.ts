// Jeu « Tu préfères… ? » : Haiku propose des duels d'affiches pour affiner le profil de goûts.
// Les œuvres vues partent dans le journal ; à la fin, Haiku résume les préférences dans le profil.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { addJournal, dedupeJournal, getDb, getProfile, listJournal, saveProfile } from "./db";
import { sameTitle } from "./guardrails";
import { SOUS_GENRES } from "./prefs";
import { renderUserContext } from "./prompt";
import { coutAppel } from "./recommend";
import { findTitle, tmdbConfigured } from "./tmdb";

export const MODELE_DUELS = "claude-haiku-5-5";
export const OBJECTIF = 50;
const LOT = 6; // paires demandées par appel

export interface Oeuvre {
  titre: string; // titre affiché (VF si TMDB le connaît)
  titre_vo: string;
  annee: number | null;
  media: "movie" | "tv";
  tmdb_id: number | null;
  poster: string | null;
}
export interface Duel {
  id: number;
  axe: string;
  a: Oeuvre;
  b: Oeuvre;
}
export type Choix = "a" | "b" | "deux" | "aucun" | "passe";
export const CHOIX: Choix[] = ["a", "b", "deux", "aucun", "passe"];

interface Ligne {
  id: number;
  axe: string;
  a: string;
  b: string;
  choix: Choix | null;
  vu_a: number | null;
  vu_b: number | null;
}

const lignes = (userId: number): Ligne[] =>
  getDb().prepare("SELECT id, axe, a, b, choix, vu_a, vu_b FROM duels WHERE user_id = ? ORDER BY id").all(userId) as unknown as Ligne[];
const versDuel = (l: Ligne): Duel => ({ id: l.id, axe: l.axe, a: JSON.parse(l.a), b: JSON.parse(l.b) });

/** Duels comptés dans l'objectif : ceux où il a donné une préférence (pas les « passe »). */
export function etatDuels(userId: number) {
  const ls = lignes(userId);
  const repondus = ls.filter((l) => l.choix && l.choix !== "passe").length;
  const enAttente = ls.filter((l) => !l.choix);
  return { repondus, objectif: OBJECTIF, prochain: enAttente.length ? versDuel(enAttente[0]) : null, enAttente: enAttente.length };
}

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

const titreDe = (o: Oeuvre) => `${o.titre}${o.titre_vo && o.titre_vo !== o.titre ? ` / ${o.titre_vo}` : ""}${o.annee ? ` (${o.annee})` : ""}`;

function historique(ls: Ligne[]): string {
  const faits = ls.filter((l) => l.choix);
  if (!faits.length) return "Aucun duel joué pour l'instant.";
  return faits
    .map((l) => {
      const a = JSON.parse(l.a) as Oeuvre;
      const b = JSON.parse(l.b) as Oeuvre;
      const vu = (x: number | null) => (x ? "vu" : "pas vu");
      const res =
        l.choix === "a" ? `préfère A` : l.choix === "b" ? `préfère B` : l.choix === "deux" ? "aime les deux" : l.choix === "aucun" ? "aucun des deux" : "passé (ne connaît pas)";
      return `- [${l.axe}] A = ${titreDe(a)} (${vu(l.vu_a)}) contre B = ${titreDe(b)} (${vu(l.vu_b)}) → ${res}`;
    })
    .join("\n");
}

const OeuvreSchema = z.object({
  titre_vf: z.string(),
  titre_vo: z.string(),
  annee: z.number().int().nullable(),
  type: z.enum(["film", "serie"]),
});
const LotSchema = z.object({
  paires: z.array(z.object({ axe: z.string(), a: OeuvreSchema, b: OeuvreSchema })),
});

const ROLE_DUELS = `Tu animes un jeu « Tu préfères… ? » pour affiner le profil de goûts d'un utilisateur (films, séries, animés).
Chaque duel oppose deux œuvres visuelles (film ou série, animés compris) qui ont TMDB comme référence.
Règles :
- Chaque duel teste UN axe précis, que tu nommes en quelques mots (ex. : « grimdark vs fantasy lumineuse », « hard SF vs space opera », « film d'action chorégraphié vs blockbuster CGI », « animé shōnen vs seinen », « rythme lent vs nerveux »).
- Les deux œuvres sont de notoriété comparable et assez connues pour qu'il en ait vu au moins une ; glisse parfois une pépite moins connue.
- Varie les axes : sous-genres, ton, rythme, époque, format (film/série/animé), type de héros (bâtisseur, stratège, survivant…).
- Pars de ce que tu sais de lui, puis creuse là où ses réponses sont surprenantes ou contradictoires, et teste aussi des zones encore inexplorées.
- Ne propose JAMAIS une œuvre déjà présente dans son journal, ni une œuvre déjà jouée dans un duel précédent, ni deux fois la même œuvre dans un lot.
- Titres exacts : titre français officiel s'il existe, titre original, année de sortie (première diffusion pour une série).`;

export interface Usage {
  cout_usd: number;
  input: number;
  output: number;
}

/** Demande un lot de paires à Haiku, les rattache à TMDB et les met en file d'attente. */
async function genererLot(userId: number): Promise<Usage> {
  const profile = getProfile(userId);
  const journal = listJournal(userId);
  const ls = lignes(userId);
  const joues = ls.flatMap((l) => [JSON.parse(l.a) as Oeuvre, JSON.parse(l.b) as Oeuvre]);

  const user = `## Duels déjà joués (ne repropose aucune de ces œuvres)\n${historique(ls)}\n\nPropose ${LOT} nouveaux duels.`;
  const response = await getClient().beta.messages.parse({
    model: MODELE_DUELS,
    max_tokens: 8000,
    output_config: { effort: "low", format: betaZodOutputFormat(LotSchema) },
    system: [
      { type: "text", text: ROLE_DUELS },
      { type: "text", text: renderUserContext(profile, journal), cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: user }],
  });
  const usage = {
    cout_usd: coutAppel(MODELE_DUELS, response.usage) ?? 0,
    input: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0),
    output: response.usage.output_tokens,
  };
  console.log(`[duels] lot Haiku : ${usage.input} tokens entrée, ${usage.output} sortie, ${usage.cout_usd.toFixed(4)} $`);
  if (response.stop_reason === "refusal" || !response.parsed_output) return usage;

  // Ce qu'il ne faut pas reproposer : journal + duels déjà générés (par id TMDB, sinon par titre).
  const cles = new Set<string>();
  for (const e of journal) if (e.tmdb_id && e.tmdb_media) cles.add(`${e.tmdb_media}:${e.tmdb_id}`);
  for (const o of joues) if (o.tmdb_id) cles.add(`${o.media}:${o.tmdb_id}`);
  const titresConnus = [...journal.map((e) => e.titre), ...joues.flatMap((o) => [o.titre, o.titre_vo])];
  const connu = (o: Oeuvre) =>
    (o.tmdb_id !== null && cles.has(`${o.media}:${o.tmdb_id}`)) ||
    titresConnus.some((t) => sameTitle(t, o.titre) || sameTitle(t, o.titre_vo));

  const resoudre = async (x: z.infer<typeof OeuvreSchema>): Promise<Oeuvre | null> => {
    const media = x.type === "film" ? "movie" : "tv";
    const base: Oeuvre = { titre: x.titre_vf || x.titre_vo, titre_vo: x.titre_vo, annee: x.annee, media, tmdb_id: null, poster: null };
    if (!tmdbConfigured()) return base;
    const m = await findTitle(media, [x.titre_vo, x.titre_vf], x.annee);
    if (!m) return null; // titre inventé ou introuvable : on écarte la paire
    return { ...base, tmdb_id: m.id, poster: m.poster, titre: m.titre || base.titre, annee: m.annee ?? base.annee };
  };

  const insert = getDb().prepare("INSERT INTO duels (user_id, axe, a, b) VALUES (?, ?, ?, ?)");
  const paires = await Promise.all(response.parsed_output.paires.map(async (p) => ({ p, a: await resoudre(p.a), b: await resoudre(p.b) })));
  for (const { p, a, b } of paires) {
    if (!a || !b || connu(a) || connu(b) || (a.tmdb_id && a.tmdb_id === b.tmdb_id && a.media === b.media)) continue;
    insert.run(userId, p.axe.slice(0, 120), JSON.stringify(a), JSON.stringify(b));
    for (const o of [a, b]) {
      if (o.tmdb_id) cles.add(`${o.media}:${o.tmdb_id}`);
      titresConnus.push(o.titre, o.titre_vo);
    }
  }
  return usage;
}

// Une seule génération à la fois par personne.
const enCours = new Map<number, Promise<Usage>>();

/** Remplit la file d'attente si elle descend sous `min` duels. */
export function remplirFile(userId: number, min = 2): Promise<Usage | null> {
  if (etatDuels(userId).enAttente >= min) return Promise.resolve(null);
  const deja = enCours.get(userId);
  if (deja) return deja;
  const p = (async () => {
    let total: Usage = { cout_usd: 0, input: 0, output: 0 };
    // Deux essais au plus si TMDB a écarté toutes les paires.
    for (let i = 0; i < 2 && etatDuels(userId).enAttente < min; i++) {
      const u = await genererLot(userId);
      total = { cout_usd: total.cout_usd + u.cout_usd, input: total.input + u.input, output: total.output + u.output };
    }
    return total;
  })().finally(() => enCours.delete(userId));
  enCours.set(userId, p);
  return p;
}

/** Enregistre la réponse ; les œuvres vues (et une préférée pas encore vue) vont dans le journal. */
export function repondre(userId: number, id: number, choix: Choix, vuA: boolean, vuB: boolean): boolean {
  const l = getDb().prepare("SELECT id, axe, a, b, choix, vu_a, vu_b FROM duels WHERE id = ? AND user_id = ?").get(id, userId) as unknown as
    | Ligne
    | undefined;
  if (!l || l.choix) return false;
  if (choix === "passe") vuA = vuB = false;
  getDb()
    .prepare("UPDATE duels SET choix = ?, vu_a = ?, vu_b = ?, repondu_at = datetime('now') WHERE id = ?")
    .run(choix, vuA ? 1 : 0, vuB ? 1 : 0, id);
  if (choix === "passe") return true;

  const { a, b } = versDuel(l);
  const journal = listJournal(userId);
  const ajouter = (o: Oeuvre, vu: boolean, prefere: boolean, autre: Oeuvre) => {
    if (!vu && !prefere) return; // pas vu et pas tenté : rien à noter
    if (o.tmdb_id && journal.some((e) => e.tmdb_id === o.tmdb_id && e.tmdb_media === o.media)) return;
    if (journal.some((e) => sameTitle(e.titre, o.titre))) return;
    addJournal(userId, {
      categorie: o.media === "movie" ? "film" : "serie",
      titre: o.annee ? `${o.titre} (${o.annee})` : o.titre,
      type: null,
      statut: vu ? "Vu" : "À voir / lire",
      progression: null,
      note: null,
      plu: prefere ? (vu ? `Préféré à « ${autre.titre} » (duel)` : `Tenté face à « ${autre.titre} » (duel)`) : null,
      deplu: vu && choix === "aucun" ? `Pas convaincu face à « ${autre.titre} » (duel)` : null,
      possede: false,
      support: null,
      possede_detail: null,
      tmdb_id: o.tmdb_id,
      tmdb_media: o.tmdb_id ? o.media : null,
    });
  };
  ajouter(a, vuA, choix === "a" || choix === "deux", b);
  ajouter(b, vuB, choix === "b" || choix === "deux", a);
  dedupeJournal(userId);
  return true;
}

const TOUS_GENRES = SOUS_GENRES.flatMap((g) => g.items);
const SyntheseSchema = z.object({
  references: z.array(z.string()).describe("5 à 10 œuvres de référence tirées des duels, au format « Titre (année) »"),
  aimes: z.array(z.string()).describe("sous-genres aimés, pris UNIQUEMENT dans la liste fournie"),
  evites: z.array(z.string()).describe("sous-genres à éviter, pris UNIQUEMENT dans la liste fournie"),
  resume: z.string().describe("2 phrases : ce que les duels révèlent de ses goûts"),
});
export const MARQUEUR = "Préférés en duel :";

/** Résume les duels et met à jour le profil (références + sous-genres), sans rien effacer. */
export async function synthese(userId: number): Promise<{ resume: string; usage: Usage }> {
  const profile = getProfile(userId);
  // Les œuvres qu'il a vraiment choisies : les références ne peuvent venir que de là.
  const preferes = lignes(userId).flatMap((l) => {
    const a = JSON.parse(l.a) as Oeuvre;
    const b = JSON.parse(l.b) as Oeuvre;
    const fmt = (o: Oeuvre) => (o.annee ? `${o.titre} (${o.annee})` : o.titre);
    return l.choix === "a" ? [fmt(a)] : l.choix === "b" ? [fmt(b)] : l.choix === "deux" ? [fmt(a), fmt(b)] : [];
  });
  const response = await getClient().beta.messages.parse({
    model: MODELE_DUELS,
    max_tokens: 4000,
    output_config: { effort: "medium", format: betaZodOutputFormat(SyntheseSchema) },
    system: `Tu analyses les réponses d'un jeu « Tu préfères… ? » pour mettre à jour un profil de goûts.
Sous-genres autorisés : ${TOUS_GENRES.join(", ")}.
Ne retiens un sous-genre que s'il ressort nettement de plusieurs duels. Profil actuel : aimés = ${profile.prefs.aimes.join(", ") || "aucun"} ; à éviter = ${profile.prefs.evites.join(", ") || "aucun"}.`,
    messages: [
      {
        role: "user",
        content: `${historique(lignes(userId))}\n\nŒuvres qu'il a choisies (les références se prennent UNIQUEMENT dans cette liste, recopiées telles quelles) :\n${preferes.join("\n")}`,
      },
    ],
  });
  const usage = {
    cout_usd: coutAppel(MODELE_DUELS, response.usage) ?? 0,
    input: response.usage.input_tokens,
    output: response.usage.output_tokens,
  };
  const s = response.parsed_output;
  if (!s) throw new Error("Synthèse incomplète, réessaie.");

  const prefs = { ...profile.prefs };
  const aimes = s.aimes.filter((g) => TOUS_GENRES.includes(g));
  prefs.aimes = [...new Set([...prefs.aimes, ...aimes])];
  prefs.evites = [...new Set([...prefs.evites, ...s.evites.filter((g) => TOUS_GENRES.includes(g) && !prefs.aimes.includes(g))])];
  const refs = s.references.filter((r) => preferes.some((p) => sameTitle(p, r))).slice(0, 10);
  const ligne = `${MARQUEUR} ${(refs.length ? refs : preferes.slice(0, 10)).join(", ")}`;
  const autres = prefs.references.split("\n").filter((x) => !x.startsWith(MARQUEUR));
  prefs.references = [...autres.filter((x) => x.trim()), ligne].join("\n");
  saveProfile(userId, { ...profile, prefs });
  return { resume: s.resume, usage };
}
