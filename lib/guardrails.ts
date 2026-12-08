// Garde-fous appliqués dans le code, après la réponse de Claude :
// 1. ne jamais proposer une œuvre déjà vue, lue ou abandonnée ;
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
}

const DEJA_FAIT = new Set(["Vu", "Lu", "Abandonné"]);
const EN_COURS = new Set(["En cours", "À reprendre"]);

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

function findEntry(journal: JournalEntry[], titre: string): JournalEntry | undefined {
  return journal.find((e) => e.titre === titre) ?? journal.find((e) => sameTitle(e.titre, titre));
}

/** Renvoie la raison d'exclusion, ou null si la proposition passe. */
export function exclusionReason(c: Candidate, journal: JournalEntry[]): string | null {
  // Correspondance exacte par identifiant TMDB
  if (c.tmdb_id) {
    const hit = journal.find(
      (e) => e.tmdb_id === c.tmdb_id && e.tmdb_media === c.tmdb_media && DEJA_FAIT.has(e.statut),
    );
    if (hit) return `déjà « ${hit.statut} » dans le journal (${hit.titre})`;
  }

  // Correspondance par titre (VF ou VO)
  for (const e of journal) {
    if (!DEJA_FAIT.has(e.statut)) continue;
    if (sameTitle(e.titre, c.titre_vf) || sameTitle(e.titre, c.titre_vo)) {
      return `déjà « ${e.statut} » dans le journal (${e.titre})`;
    }
  }

  // Même titre qu'une œuvre en cours, mais dans un autre format : c'est une adaptation
  for (const e of journal) {
    if (!EN_COURS.has(e.statut) || e.categorie === c.categorie) continue;
    if (sameTitle(e.titre, c.titre_vf) || sameTitle(e.titre, c.titre_vo)) {
      return `adaptation de « ${e.titre} », en cours (${e.progression ?? "progression inconnue"}) : risque de spoiler`;
    }
  }

  // Liens déclarés par Claude avec des œuvres du journal
  for (const lien of c.liens_journal) {
    const e = findEntry(journal, lien.titre_journal);
    if (!e) continue;
    if (lien.relation === "meme_oeuvre" && DEJA_FAIT.has(e.statut)) {
      return `déjà « ${e.statut} » dans le journal (${e.titre})`;
    }
    if (lien.relation !== "meme_oeuvre" && EN_COURS.has(e.statut)) {
      return `${lien.relation.replace("_", "-")} de « ${e.titre} », en cours (${e.progression ?? "progression inconnue"}) : risque de spoiler`;
    }
  }
  return null;
}
