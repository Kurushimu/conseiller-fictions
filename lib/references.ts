// Œuvres de référence : la ligne remplie par « Affiner mes goûts » ne garde que les familles cochées.
import { sameTitle } from "./guardrails";
import { categoriesActives } from "./prefs";
import type { JournalEntry, Prefs } from "./types";

export const MARQUEUR_REFS = "Préférés (Affiner mes goûts) :";

/** Retire de la ligne « Préférés » les titres du journal d'une famille décochée (le texte libre reste tel quel). */
export function referencesFiltrees(prefs: Pick<Prefs, "references" | "categories">, journal: Pick<JournalEntry, "titre" | "categorie">[]): string {
  const cats = categoriesActives(prefs);
  if (cats.length === 3) return prefs.references;
  const horsFamille = (t: string) => journal.some((e) => !cats.includes(e.categorie) && sameTitle(e.titre, t)) && !journal.some((e) => cats.includes(e.categorie) && sameTitle(e.titre, t));
  return prefs.references
    .split("\n")
    .flatMap((l) => {
      if (!l.startsWith(MARQUEUR_REFS)) return [l];
      const titres = l.slice(MARQUEUR_REFS.length).split(",").map((t) => t.trim()).filter((t) => t && !horsFamille(t));
      return titres.length ? [`${MARQUEUR_REFS} ${titres.join(", ")}`] : [];
    })
    .join("\n");
}
