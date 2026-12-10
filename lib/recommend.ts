import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { exclusionReason, sameTitle } from "./guardrails";
import { renderUserContext, SYSTEM_ROLE } from "./prompt";
import { findBook } from "./openlibrary";
import { clesPermises, normaliserType, oeuvrePermise } from "./prefs";
import { horsPlateformes } from "./platforms";
import { refusBloquant } from "./refus";
import { findTitle, movieCollection, watchProviders } from "./tmdb";
import type { JournalEntry, Profile, Recommendation, RecommendResult, Refus } from "./types";

// Sonnet 5.5 pour les recommandations (choix du projet). Haiku 5.5 viendra plus tard pour le « mode éco ».
export const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
/** Mode éco : quand le quota de recos premium est épuisé. */
export const MODEL_ECO = process.env.CLAUDE_MODEL_ECO || "claude-haiku-5-5";

const CandidatSchema = z.object({
  slot: z.enum(["sure", "a_cote", "pari"]),
  categorie: z.enum(["film", "serie", "livre"]),
  titre_vf: z.string(),
  titre_vo: z.string(),
  auteur: z.string().nullable().describe("Lectures : auteur principal (ou scénariste). null pour un film ou une série."),
  annee: z.number().int().nullable(),
  format: z.string().describe("Ex. : Film, Série live, Série animée, Roman, Comics, Manga, Manhwa, BD"),
  type: z
    .enum(["Live action", "Animation", "Animation japonaise", "Animation américaine", "Dessin animé / autre animation", "Roman", "Comics", "Manga", "Manhwa", "BD franco-belge"])
    .describe("Film : Live action ou Animation. Série : Live action, Animation japonaise, Animation américaine ou Dessin animé / autre animation. Livre : Roman, Comics, Manga, Manhwa ou BD franco-belge."),
  duree: z.string().describe("Ex. : 2h10, 3 saisons (24 épisodes de 50 min), 5 tomes"),
  sous_genres: z.array(z.string()),
  pourquoi: z.string(),
  avertissement: z.string().nullable(),
  ou_le_trouver: z.string(),
  liens_journal: z.array(
    z.object({
      titre_journal: z.string(),
      relation: z.enum(["meme_oeuvre", "adaptation", "suite", "spin_off"]),
    }),
  ),
});

const ReponseSchema = z.object({
  mot_du_conseiller: z.string(),
  question: z.string().nullable(),
  rappel_liste: z.string().nullable().describe("Titre exact d'une œuvre de sa liste « À voir / lire » qui colle à l'envie, ou null"),
  candidats: z.array(CandidatSchema),
});

type Candidat = z.infer<typeof CandidatSchema>;

const SLOTS = ["sure", "a_cote", "pari"] as const;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

export class ConseillerError extends Error {}

export interface OptionsReco {
  /** Recos refusées encore actives : jamais reproposées, et données au conseiller pour qu'il apprenne. */
  refus?: Refus[];
  /** Films et séries seulement s'ils sont inclus dans l'abonnement d'une de ses plateformes. */
  plateformesSeules?: boolean;
}

/** Le filtre plateformes ne s'applique que si la personne a indiqué ses plateformes. */
export const filtreActif = (profile: Profile, o: OptionsReco) => Boolean(o.plateformesSeules && profile.plateformes.length);

async function askClaude(
  model: string,
  profile: Profile,
  journal: JournalEntry[],
  envie: string,
  deja_ecartes: string[],
  recents: string[],
  opts: OptionsReco,
) {
  const today = new Date().toLocaleDateString("fr-BE", { day: "numeric", month: "long", year: "numeric" });
  let userText = `Date du jour : ${today}.\n\nMon envie du moment :\n${envie}`;
  if (recents.length) {
    userText += `\n\nDéjà proposés récemment (ne les repropose pas) : ${recents.join(" ; ")}.`;
  }
  if (deja_ecartes.length) {
    userText += `\n\nNe propose pas ces titres, déjà écartés : ${deja_ecartes.join(" ; ")}.`;
  }
  if (filtreActif(profile, opts)) {
    userText +=
      `\n\nFiltre plateformes activé : pour les films et les séries, propose uniquement des œuvres incluses dans l'abonnement ` +
      `d'une de mes plateformes en Belgique (${profile.plateformes.join(", ")}), pas en location ni à l'achat. ` +
      `Les lectures ne sont pas concernées. Dans le doute sur une dispo, choisis une autre œuvre.`;
  }

  const eco = model === MODEL_ECO;
  const response = await getClient().beta.messages.parse({
    model,
    max_tokens: 16000,
    // Si un filtre de sécurité refuse à tort, l'API relance sur un modèle de secours
    // (pas proposé pour Haiku : en mode éco, on s'en passe).
    ...(eco ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    output_config: { effort: eco ? "medium" : "high", format: betaZodOutputFormat(ReponseSchema) },
    system: [
      // Les deux blocs sont mis en cache : on ne paie plein tarif que la partie qui change (l'envie).
      { type: "text", text: SYSTEM_ROLE, cache_control: { type: "ephemeral" } },
      { type: "text", text: renderUserContext(profile, journal, opts.refus ?? []), cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: userText }],
  });

  if (response.stop_reason === "refusal") {
    throw new ConseillerError("Le conseiller a refusé cette demande. Reformule ton envie.");
  }
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new ConseillerError("Réponse incomplète du conseiller, réessaie.");
  }
  // Le modèle qui a vraiment répondu : celui de l'entrée « fallback_message » si l'API a basculé.
  const secours = (response.usage.iterations ?? []).find((i) => i.type === "fallback_message");
  const modele = secours && "model" in secours ? String(secours.model) : String(response.model);
  console.log(
    `[conseiller] modèle demandé ${model}, a répondu : ${modele}${secours ? " (FALLBACK)" : ""} · ` +
      `tokens entrée ${response.usage.input_tokens}, cache lu ${response.usage.cache_read_input_tokens ?? 0}, ` +
      `cache écrit ${response.usage.cache_creation_input_tokens ?? 0}, sortie ${response.usage.output_tokens}`,
  );
  return { data: response.parsed_output, usage: response.usage, modele, fallback: Boolean(secours) };
}

// Tarifs publics Anthropic en $ par million de tokens (déc. 2026).
// Cache : écriture 5 min = 1,25 × l'entrée ; lecture = tarif « cache read » du modèle.
const TARIFS: Record<string, { input: number; output: number; cache_read: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cache_read: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cache_read: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cache_read: 0.2 },
  "claude-opus-4-8": { input: 5, output: 25, cache_read: 0.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cache_read: 0.01 },
};

export function coutAppel(modele: string, u: Anthropic.Beta.BetaUsage): number | null {
  const t = TARIFS[modele];
  if (!t) return null;
  const write = u.cache_creation_input_tokens ?? 0;
  const read = u.cache_read_input_tokens ?? 0;
  return (u.input_tokens * t.input + write * t.input * 1.25 + read * t.cache_read + u.output_tokens * t.output) / 1_000_000;
}

async function enrich(c: Candidat): Promise<Recommendation & { _c: Candidat; _collection: number | null }> {
  const rec: Recommendation & { _c: Candidat; _collection: number | null } = {
    _c: c,
    _collection: null,
    slot: c.slot,
    titre_vf: c.titre_vf,
    titre_vo: c.titre_vo,
    annee: c.annee,
    format: c.format,
    duree: c.duree,
    sous_genres: c.sous_genres,
    pourquoi: c.pourquoi,
    avertissement: c.avertissement,
    ou_le_trouver: c.ou_le_trouver,
    poster: null,
    tmdb_id: null,
    tmdb_media: null,
    dispo: null,
  };
  if (c.categorie === "livre") {
    try {
      const f = await findBook([c.titre_vo, c.titre_vf], c.auteur);
      if (f) {
        rec.poster = f.couverture;
        rec.auteurs = f.auteurs;
        rec.pages = f.pages;
        rec.fiche = f.lien;
      }
    } catch (err) {
      console.warn("Open Library indisponible :", err);
    }
    if (!rec.auteurs?.length && c.auteur) rec.auteurs = [c.auteur];
    return rec;
  }
  const media = c.categorie === "film" ? "movie" : "tv";
  try {
    const match = await findTitle(media, [c.titre_vo, c.titre_vf], c.annee);
    if (match) {
      rec.tmdb_id = match.id;
      rec.tmdb_media = match.media;
      rec.poster = match.poster;
      [rec.dispo, rec._collection] = await Promise.all([watchProviders(media, match.id), media === "movie" ? movieCollection(match.id) : null]);
    }
  } catch (err) {
    console.warn("TMDB indisponible :", err);
  }
  return rec;
}

export async function recommend(
  profile: Profile,
  journal: JournalEntry[],
  envie: string,
  recents: string[] = [],
  model: string = MODEL,
  opts: OptionsReco = {},
): Promise<RecommendResult> {
  const usage: RecommendResult["usage"] = {
    input: 0,
    cache_read: 0,
    cache_write: 0,
    output: 0,
    modeles: [],
    fallback: false,
    cout_usd: 0,
  };
  const exclus: string[] = [];
  const retenus = new Map<string, Recommendation>();
  let mot = "";
  let question: string | null = null;
  let rappel: string | null = null;

  const filtre = filtreActif(profile, opts);
  const permises = clesPermises(profile.prefs);
  // Au plus 2 appels (3 avec le filtre plateformes, qui écarte davantage) : les suivants seulement si une case est vide.
  for (let essai = 0; essai < (filtre ? 3 : 2) && retenus.size < SLOTS.length; essai++) {
    const { data, usage: u, modele, fallback } = await askClaude(model, profile, journal, envie, exclus.map((e) => e.split(" — ")[0]), recents, opts);
    if (!usage.modeles.includes(modele)) usage.modeles.push(modele);
    usage.fallback ||= fallback;
    const cout = coutAppel(modele, u);
    usage.cout_usd = cout === null || usage.cout_usd === null ? null : usage.cout_usd + cout;
    usage.input += u.input_tokens;
    usage.cache_read += u.cache_read_input_tokens ?? 0;
    usage.cache_write += u.cache_creation_input_tokens ?? 0;
    usage.output += u.output_tokens;
    if (!mot) {
      mot = data.mot_du_conseiller;
      question = data.question;
      // Rappel d'une œuvre de sa liste : seulement si elle y est vraiment, avec son titre du journal.
      const t = data.rappel_liste;
      const e = t ? journal.find((j) => j.statut === "À voir / lire" && oeuvrePermise(permises, j.categorie, j.type) && (j.titre === t || sameTitle(j.titre, t))) : undefined;
      rappel = e?.titre ?? null;
    }

    const candidats = data.candidats.filter((c) => {
      if (retenus.has(c.slot)) return false;
      if (oeuvrePermise(permises, c.categorie, normaliserType(c.categorie, c.type))) return true;
      exclus.push(`${c.titre_vf} — format non coché dans ton profil`);
      return false;
    });
    const enrichis = await Promise.all(candidats.map(enrich));
    for (const r of enrichis) {
      if (retenus.has(r.slot)) continue;
      const raison =
        exclusionReason({ ...r._c, tmdb_id: r.tmdb_id, tmdb_media: r.tmdb_media, tmdb_collection: r._collection }, journal) ??
        (recents.some((t) => sameTitle(t, r.titre_vf) || sameTitle(t, r.titre_vo)) ? "déjà proposé récemment" : null) ??
        refusBloquant(r, opts.refus ?? []) ??
        (filtre ? horsPlateformes(r, r._c.categorie, profile.plateformes) : null);
      if (raison) {
        exclus.push(`${r.titre_vf} — ${raison}`);
        continue;
      }
      const { _c, _collection, ...rec } = r;
      retenus.set(r.slot, rec);
    }
  }

  return {
    recommandations: SLOTS.flatMap((s) => (retenus.has(s) ? [retenus.get(s)!] : [])),
    mot_du_conseiller: mot,
    question,
    rappel_liste: rappel,
    exclus,
    filtre_plateformes: filtre,
    usage,
  };
}
