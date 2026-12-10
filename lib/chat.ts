// Discussion libre : Haiku comprend le message, répond, et PROPOSE des changements du journal
// (appliqués seulement après validation). Une demande de reco est confiée à Sonnet (recommend.ts).
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getProfile, listJournal } from "./db";
import { renderUserContext } from "./prompt";
import { coutAppel } from "./recommend";
import { findTitle, tmdbConfigured } from "./tmdb";
import { MOTIFS_ARRET, STATUTS, type JournalEntry } from "./types";

export const MODELE_CHAT = "claude-haiku-5-5";

export interface MessageChat {
  role: "user" | "assistant";
  content: string;
}

const ActionSchema = z.object({
  op: z.enum(["ajouter", "modifier"]),
  journal_id: z.number().int().nullable().describe("id #… de l'entrée du journal pour « modifier », sinon null"),
  categorie: z.enum(["film", "serie", "livre"]),
  titre: z.string().describe("titre français officiel (ou titre de l'entrée du journal pour « modifier »)"),
  titre_vo: z.string().nullable(),
  annee: z.number().int().nullable(),
  statut: z.enum(STATUTS).nullable(),
  note: z.number().nullable().describe("sur 10, seulement s'il l'a donnée ou acceptée"),
  progression: z.string().nullable().describe("où il en est, format « Saison 2, épisode 5 », « Tome 3, chapitre 12 » ou « 45 min sur 2 h 10 »"),
  motif_arret: z.enum(["decroche", "pas_aime"]).nullable().describe("s'il s'est arrêté en route : decroche (manque de temps, sortie hebdo, pas un rejet) ou pas_aime"),
  plu: z.string().nullable().describe("ce qui lui a plu, en quelques mots, avec ses mots"),
  deplu: z.string().nullable().describe("ce qui lui a déplu, en quelques mots, avec ses mots"),
  resume: z.string().describe("le changement en une ligne, ex. « Dune : Deuxième partie → Vu, 9/10 »"),
});
const ReponseSchema = z.object({
  reponse: z.string().describe("ta réponse, courte, en français, ton de pote cinéphile"),
  actions: z.array(ActionSchema).describe("changements du journal à proposer (vide si aucun)"),
  recommandation: z.string().nullable().describe("s'il demande une recommandation : son envie reformulée en une phrase complète ; sinon null"),
});
export type ActionChat = z.infer<typeof ActionSchema> & { tmdb_id: number | null; tmdb_media: "movie" | "tv" | null; poster: string | null };

const ROLE = `Tu es Flair, le conseiller perso de l'utilisateur (films, séries, animés, livres, manga, comics), dans une discussion libre sur téléphone. Tu tiens son journal à jour.
Ce que tu fais :
1. Il raconte ce qu'il a vu, lu, commencé ou abandonné (« j'ai vu Dune 2, adoré, 9/10, la fin un peu rapide », « j'ai lâché Andor ») : propose les changements dans "actions".
   - Œuvre déjà dans le journal (liste ci-dessous, avec #id) → op "modifier" avec son journal_id ; ne remplis que ce qui change.
   - Sinon → op "ajouter", avec le titre français officiel, le titre original et l'année.
   - Statuts possibles : ${STATUTS.join(", ")}. Note sur 10 seulement s'il la donne ou accepte celle que tu proposes. Plu / déplu : ses mots, résumés.
   - Vu en partie (« j'ai vu la moitié de X, j'ai décroché ») : statut « À reprendre » s'il compte reprendre, « Abandonné » sinon (« En cours » s'il continue), la progression la plus précise possible, et le motif : decroche (manque de temps, sortie hebdo, pas accroché au rythme sans rejet) ou pas_aime (avec la raison dans déplu). Si le motif n'est pas clair, demande-le.
   - N'invente rien : s'il manque une info décisive (quelle saison, quel film d'une saga ?), demande-la au lieu de deviner.
   - Les changements ne sont appliqués que s'il les valide : dis-lui simplement de vérifier la carte.
2. Il veut noter ses œuvres (« aide-moi à noter mon journal ») : prends les œuvres vues ou lues SANS note (liste ci-dessous), UNE à la fois. Pose une question courte (qu'en as-tu pensé ? ce qui t'a marqué ?). Quand il répond, propose une note sur 10 cohérente avec ce qu'il dit, dans une action "modifier", puis enchaîne sur la suivante.
3. Il demande une recommandation (« un truc pour ce soir », « une série comme X ») : remplis "recommandation" avec son envie complète (temps, énergie, ambiance, format, références citées dans la discussion), et réponds juste que tu cherches. Ne recommande jamais toi-même de titre dans "reponse" : c'est un autre conseiller, plus puissant, qui s'en charge.
4. Sinon, discute normalement, en restant bref.
Règles : ZÉRO spoiler, surtout sur ce qu'il est en train de voir ou lire (respecte sa progression). Réponses courtes, faciles à lire sur téléphone.`;

function ligneJournal(e: JournalEntry): string {
  const bits = [e.statut, e.note !== null ? `${e.note}/10` : null, e.progression, e.motif_arret ? MOTIFS_ARRET[e.motif_arret] : null, e.plu && `plu : ${e.plu}`, e.deplu && `déplu : ${e.deplu}`];
  return `#${e.id} [${e.categorie}] ${e.titre} — ${bits.filter(Boolean).join(" · ")}`;
}

function contexte(userId: number): string {
  const profile = getProfile(userId);
  const journal = listJournal(userId);
  const sansNote = journal.filter((e) => (e.statut === "Vu" || e.statut === "Lu") && e.note === null);
  // Le profil seul (sans la section journal, remplacée par une liste avec les #id).
  const profil = renderUserContext(profile, [], [], journal).replace(/\n# Son journal \(titres exacts\)\s*$/, "");
  return [
    profil,
    "",
    "# Son journal (avec les #id à utiliser pour « modifier »)",
    ...journal.map(ligneJournal),
    "",
    `# Œuvres vues ou lues sans note (${sansNote.length})`,
    ...sansNote.map((e) => `#${e.id} ${e.titre}`),
  ].join("\n");
}

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

export async function discuter(userId: number, messages: MessageChat[]) {
  const historique = messages.slice(-20).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  const response = await getClient().beta.messages.parse({
    model: MODELE_CHAT,
    max_tokens: 4000,
    output_config: { effort: "low", format: betaZodOutputFormat(ReponseSchema) },
    system: [
      { type: "text", text: ROLE },
      // Profil + journal en cache : les messages suivants de la discussion coûtent presque rien.
      { type: "text", text: contexte(userId), cache_control: { type: "ephemeral" } },
    ],
    messages: historique,
  });
  const usage = {
    modele: String(response.model),
    cout_usd: coutAppel(MODELE_CHAT, response.usage) ?? 0,
    input: response.usage.input_tokens,
    cache_read: response.usage.cache_read_input_tokens ?? 0,
    cache_write: response.usage.cache_creation_input_tokens ?? 0,
    output: response.usage.output_tokens,
  };
  console.log(
    `[discussion] ${usage.modele} · entrée ${usage.input}, cache lu ${usage.cache_read}, écrit ${usage.cache_write}, sortie ${usage.output} · ${usage.cout_usd.toFixed(4)} $`,
  );
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    return { reponse: "Je n'ai pas compris, tu peux reformuler ?", actions: [] as ActionChat[], recommandation: null, usage };
  }
  const { reponse, actions, recommandation } = response.parsed_output;

  // Rattache les ajouts de films et séries à TMDB, pour montrer l'affiche et confirmer la bonne œuvre.
  const journal = listJournal(userId);
  const enrichies: ActionChat[] = await Promise.all(
    actions.map(async (a) => {
      const e = a.op === "modifier" && a.journal_id ? journal.find((j) => j.id === a.journal_id) : undefined;
      if (a.op === "modifier" && !e) return { ...a, op: "ajouter" as const, journal_id: null, tmdb_id: null, tmdb_media: null, poster: null };
      if (e) return { ...a, titre: e.titre, categorie: e.categorie, tmdb_id: e.tmdb_id, tmdb_media: e.tmdb_media, poster: null };
      if (a.categorie === "livre" || !tmdbConfigured()) return { ...a, tmdb_id: null, tmdb_media: null, poster: null };
      const m = await findTitle(a.categorie === "film" ? "movie" : "tv", [a.titre_vo ?? "", a.titre], a.annee).catch(() => null);
      return m
        ? { ...a, titre: m.titre || a.titre, annee: m.annee ?? a.annee, tmdb_id: m.id, tmdb_media: m.media, poster: m.poster }
        : { ...a, tmdb_id: null, tmdb_media: null, poster: null };
    }),
  );
  return { reponse, actions: enrichies, recommandation, usage };
}
