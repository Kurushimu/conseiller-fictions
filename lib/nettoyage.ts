// Nettoyage des ajouts de l'ancien jeu de duels (avant le 08/12/2026) : chaque affiche était cochée « Vu »
// par défaut, si bien que les DEUX œuvres de chaque duel partaient dans le journal, même sans choix explicite.
import { deleteJournal, getDb, listJournal, sauvegarderJournal } from "./db";
import { sameTitle } from "./guardrails";
import type { JournalEntry } from "./types";

interface AncienneOeuvre {
  titre: string;
  titre_vo?: string;
  media: "movie" | "tv";
  tmdb_id: number | null;
  journal_id?: number;
}

export interface Candidat {
  id: number;
  titre: string;
  statut: string;
  /** Vrai si c'est l'œuvre qu'il a choisie dans le duel : on la garde par défaut. */
  choisie: boolean;
  /** Vrai s'il l'a modifiée depuis (note ajoutée…) : on la garde par défaut. */
  modifiee: boolean;
}

/** Entrées du journal créées par l'ancien jeu, avec ce qui a été réellement choisi. */
export function candidatsNettoyage(userId: number): Candidat[] {
  const d = getDb();
  let lignes: { a: string; b: string; choix: string }[] = [];
  try {
    lignes = d.prepare("SELECT a, b, choix FROM duels WHERE user_id = ? AND choix IS NOT NULL AND choix != 'passe' AND axe NOT LIKE '[vérifié]%'").all(userId) as typeof lignes;
  } catch {
    return [];
  }
  const journal = listJournal(userId);
  const trouver = (o: AncienneOeuvre): JournalEntry | undefined =>
    (o.tmdb_id ? journal.find((e) => e.tmdb_id === o.tmdb_id && e.tmdb_media === o.media) : undefined) ||
    journal.find((e) => sameTitle(e.titre, o.titre));
  const parId = new Map<number, Candidat>();
  for (const l of lignes) {
    const a = JSON.parse(l.a) as AncienneOeuvre;
    const b = JSON.parse(l.b) as AncienneOeuvre;
    if (a.journal_id || b.journal_id) continue; // nouveaux duels : entre œuvres déjà au journal, rien n'est ajouté
    for (const [o, choisie] of [
      [a, l.choix === "a" || l.choix === "deux"],
      [b, l.choix === "b" || l.choix === "deux"],
    ] as const) {
      const e = trouver(o);
      if (!e) continue;
      const texteDuel = (s: string | null) => !s || s.includes("(duel)");
      const modifiee = e.note !== null || !texteDuel(e.plu) || !texteDuel(e.deplu) || !!e.progression;
      const deja = parId.get(e.id);
      parId.set(e.id, { id: e.id, titre: e.titre, statut: e.statut, choisie: choisie || !!deja?.choisie, modifiee });
    }
  }
  return [...parId.values()].sort((x, y) => Number(x.choisie) - Number(y.choisie) || x.titre.localeCompare(y.titre));
}

/** Supprime les entrées demandées, seulement si elles font bien partie des candidats. */
export function nettoyer(userId: number, ids: number[]): number {
  const ok = new Set(candidatsNettoyage(userId).map((c) => c.id));
  let n = 0;
  if (ids.some((id) => ok.has(id))) sauvegarderJournal(userId, "Nettoyage du journal", true);
  for (const id of ids) {
    if (!ok.has(id)) continue;
    deleteJournal(userId, id);
    n++;
  }
  // Vérifié une fois pour toutes : on ne le redemande plus.
  getDb().prepare("UPDATE duels SET axe = '[vérifié] ' || axe WHERE user_id = ? AND choix IS NOT NULL AND a NOT LIKE '%\"journal_id\":%'").run(userId);
  return n;
}
