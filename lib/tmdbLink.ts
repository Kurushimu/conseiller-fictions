// Rattache les films et séries du journal à leur fiche TMDB (identifiant + saga),
// pour que les garde-fous comparent des identifiants et pas seulement des titres.
// Chaque entrée n'est cherchée qu'une fois (puis à nouveau si son titre change).
import { dedupeJournal, journalToLink, setJournalTmdb } from "./db";
import { closeTitle } from "./guardrails";
import { findJournalTitle, movieCollection, tmdbConfigured } from "./tmdb";
import type { JournalEntry } from "./types";

type Bilan = { relies: number; introuvables: string[]; fusions: string[] };

// Un seul rattachement à la fois par compte : un gros import Letterboxd et une demande
// de reco simultanés partagent le même travail au lieu de le faire deux fois.
const enCours = new Map<number, Promise<Bilan>>();

export function linkJournal(userId: number): Promise<Bilan> {
  const deja = enCours.get(userId);
  if (deja) return deja;
  const p = run(userId).finally(() => enCours.delete(userId));
  enCours.set(userId, p);
  return p;
}

/** Attend le rattachement au plus `ms` millisecondes (il continue en arrière-plan au-delà). */
export async function linkJournalAtMost(userId: number, ms: number): Promise<void> {
  await Promise.race([linkJournal(userId).catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);
}

async function linkOne(e: JournalEntry): Promise<boolean> {
  const media = e.categorie === "film" ? "movie" : "tv";
  if (e.tmdb_id) {
    // Déjà un identifiant (reco ajoutée, flux Letterboxd) : il manque juste la saga.
    const collection = (e.tmdb_media ?? media) === "movie" ? await movieCollection(e.tmdb_id) : null;
    setJournalTmdb(e.id, { tmdb_id: e.tmdb_id, tmdb_media: e.tmdb_media ?? media, tmdb_collection: collection });
    return true;
  }
  const hit = await findJournalTitle(media, e.titre, closeTitle);
  setJournalTmdb(e.id, { tmdb_id: hit?.id ?? null, tmdb_media: hit?.id ? media : null, tmdb_collection: hit?.collection ?? null });
  return Boolean(hit);
}

async function run(userId: number): Promise<Bilan> {
  // Sans TMDB, on fusionne quand même les doublons de titre.
  if (!tmdbConfigured()) return { relies: 0, introuvables: [], fusions: dedupeJournal(userId) };
  let relies = 0;
  const introuvables: string[] = [];
  const file = journalToLink(userId);
  // 5 recherches en parallèle : un export Letterboxd de plusieurs centaines de films passe en quelques minutes.
  const worker = async () => {
    for (let e = file.shift(); e; e = file.shift()) {
      try {
        if (await linkOne(e)) relies++;
        else introuvables.push(e.titre);
      } catch (err) {
        // TMDB injoignable : on réessaiera plus tard (tmdb_checked reste à 0).
        console.warn(`TMDB : rattachement impossible pour « ${e.titre} »`, err);
      }
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  // Une fois les identifiants connus, deux entrées pour la même fiche TMDB sont fusionnées.
  return { relies, introuvables, fusions: dedupeJournal(userId) };
}
