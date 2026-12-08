// Rattache les films et séries du journal à leur fiche TMDB (identifiant + saga),
// pour que les garde-fous comparent des identifiants et pas seulement des titres.
// Chaque entrée n'est cherchée qu'une fois (puis à nouveau si son titre change).
import { journalToLink, setJournalTmdb } from "./db";
import { closeTitle } from "./guardrails";
import { findJournalTitle, movieCollection, tmdbConfigured } from "./tmdb";

export async function linkJournal(userId: number): Promise<{ relies: number; introuvables: string[] }> {
  if (!tmdbConfigured()) return { relies: 0, introuvables: [] };
  let relies = 0;
  const introuvables: string[] = [];
  for (const e of journalToLink(userId)) {
    const media = e.categorie === "film" ? "movie" : "tv";
    try {
      if (e.tmdb_id) {
        // Déjà un identifiant (ajouté depuis une reco) : il manque juste la saga.
        const collection = (e.tmdb_media ?? media) === "movie" ? await movieCollection(e.tmdb_id) : null;
        setJournalTmdb(e.id, { tmdb_id: e.tmdb_id, tmdb_media: e.tmdb_media ?? media, tmdb_collection: collection });
        relies++;
        continue;
      }
      const hit = await findJournalTitle(media, e.titre, closeTitle);
      setJournalTmdb(e.id, { tmdb_id: hit?.id ?? null, tmdb_media: hit?.id ? media : null, tmdb_collection: hit?.collection ?? null });
      if (hit) relies++;
      else introuvables.push(e.titre);
    } catch (err) {
      // TMDB injoignable : on réessaiera plus tard (tmdb_checked reste à 0).
      console.warn(`TMDB : rattachement impossible pour « ${e.titre} »`, err);
    }
  }
  return { relies, introuvables };
}
