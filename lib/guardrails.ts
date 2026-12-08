// Garde-fous appliqués dans le code, après la réponse de Claude :
// 1. ne jamais proposer une œuvre déjà dans le journal, quel que soit son statut
//    (vue, lue, abandonnée, en cours, ou déjà dans la liste « À voir / lire » :
//    il la connaît déjà, l'appli la rappelle à part) ;
// 2. ne jamais proposer une adaptation, une suite ou un spin-off d'une œuvre
//    en cours (risque de spoiler au-delà de là où on en est).
import type { JournalEntry } from "./types";

export type Relation = "meme_oeuvre" | "adaptation" | "suite" | "spin_off";

export interface Candidate {
  categorie: "film" | "serie" | "livre";
  titre_vf: string;
  titre_vo: string;
  liens_journal: { titre_journal: string; relation: Relation }[];
  tmdb_id?: number | null;
  tmdb_media?: "movie" | "tv" | null;
  tmdb_collection?: number | null;
}

const DEJA_FAIT = new Set(["Vu", "Lu", "Abandonné"]);
const STATUTS_EN_COURS = new Set(["En cours", "À reprendre"]);
// Pas fini : risque de spoiler sur la suite (y compris un abandon « décroché », qu'il pourrait reprendre).
const EN_COURS = { has: (s: string, e?: { motif_arret?: string | null }) => STATUTS_EN_COURS.has(s) || (s === "Abandonné" && e?.motif_arret === "decroche") };

function dejaLa(e: JournalEntry): string {
  return e.statut === "À voir / lire" ? `déjà dans ta liste à voir (${e.titre})` : `déjà « ${e.statut} » dans le journal (${e.titre})`;
}

/** "Le Seigneur des Anneaux (films)" -> "seigneur des anneaux" */
export function normalize(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(le|la|les|l|the|un|une|a)\s+/, "")
    .replace(/\s+/g, " ");
}

/** Même titre, ou l'un commence par l'autre (« hunger games » / « hunger games l embrasement »). */
export function sameTitle(a: string, b: string): boolean {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 4 && long.startsWith(short + " ");
}

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/**
 * Comme sameTitle, mais tolère une petite faute de graphie (« Baahubali » / « Bāhubali »,
 * « Fondation » / « Foundation »). Sert à rattacher le journal à TMDB, pas à exclure.
 */
export function closeTitle(a: string, b: string): boolean {
  if (sameTitle(a, b)) return true;
  const x = normalize(a);
  const y = normalize(b);
  if (Math.min(x.length, y.length) < 5) return false;
  return distance(x, y) / Math.max(x.length, y.length) <= 0.15;
}

function findEntry(journal: JournalEntry[], titre: string): JournalEntry | undefined {
  return journal.find((e) => e.titre === titre) ?? journal.find((e) => sameTitle(e.titre, titre));
}

/** Renvoie la raison d'exclusion, ou null si la proposition passe. */
export function exclusionReason(c: Candidate, journal: JournalEntry[]): string | null {
  // Correspondance exacte par identifiant TMDB
  if (c.tmdb_id) {
    const hit = journal.find(
      (e) => e.tmdb_id === c.tmdb_id && e.tmdb_media === c.tmdb_media,
    );
    if (hit) return dejaLa(hit);
  }

  // Même saga TMDB qu'un film du journal (« Baahubali 2 » quand « Baahubali » y est, un épisode d'une saga vue…)
  if (c.tmdb_collection) {
    const hit = journal.find((e) => e.tmdb_collection === c.tmdb_collection);
    if (hit) {
      return EN_COURS.has(hit.statut, hit)
        ? `même saga que « ${hit.titre} », en cours : risque de spoiler`
        : `même saga que « ${hit.titre} » (${hit.statut === "À voir / lire" ? "déjà dans ta liste" : hit.statut})`;
    }
  }

  // Correspondance par titre (VF ou VO)
  // (une œuvre vue, lue ou abandonnée bloque aussi ses autres formats ; le reste, seulement le même format)
  for (const e of journal) {
    if (!DEJA_FAIT.has(e.statut) && e.categorie !== c.categorie) continue;
    if (sameTitle(e.titre, c.titre_vf) || sameTitle(e.titre, c.titre_vo)) {
      return dejaLa(e);
    }
  }

  // Même titre qu'une œuvre en cours, mais dans un autre format : c'est une adaptation
  for (const e of journal) {
    if (!EN_COURS.has(e.statut, e) || e.categorie === c.categorie) continue;
    if (sameTitle(e.titre, c.titre_vf) || sameTitle(e.titre, c.titre_vo)) {
      return `adaptation de « ${e.titre} », en cours (${e.progression ?? "progression inconnue"}) : risque de spoiler`;
    }
  }

  // Liens déclarés par Claude avec des œuvres du journal
  for (const lien of c.liens_journal) {
    const e = findEntry(journal, lien.titre_journal);
    if (!e) continue;
    if (lien.relation === "meme_oeuvre") {
      return dejaLa(e);
    }
    if (EN_COURS.has(e.statut, e)) {
      return `${lien.relation.replace("_", "-")} de « ${e.titre} », en cours (${e.progression ?? "progression inconnue"}) : risque de spoiler`;
    }
  }
  return null;
}
