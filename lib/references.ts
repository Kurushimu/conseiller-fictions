// Œuvres de référence : la ligne remplie par « Affiner mes goûts » ne garde que les familles et sous-catégories cochées.
import { sameTitle } from "./guardrails";
import { clesPermises, oeuvrePermise, TOUTES_CLES } from "./prefs";
import type { JournalEntry, Prefs } from "./types";

export const MARQUEUR_REFS = "Préférés (Affiner mes goûts) :";

/** Retire de la ligne « Préférés » les titres du journal hors de ce qu'il a coché (le texte libre reste tel quel). */
export function referencesFiltrees(prefs: Pick<Prefs, "references" | "categories" | "types">, journal: Pick<JournalEntry, "titre" | "categorie" | "type">[]): string {
  const cles = clesPermises(prefs);
  if (cles.length === TOUTES_CLES.length) return prefs.references;
  const ok = (e: Pick<JournalEntry, "categorie" | "type">) => oeuvrePermise(cles, e.categorie, e.type);
  const horsFamille = (t: string) => journal.some((e) => !ok(e) && sameTitle(e.titre, t)) && !journal.some((e) => ok(e) && sameTitle(e.titre, t));
  return prefs.references
    .split("\n")
    .flatMap((l) => {
      if (!l.startsWith(MARQUEUR_REFS)) return [l];
      const titres = l.slice(MARQUEUR_REFS.length).split(",").map((t) => t.trim()).filter((t) => t && !horsFamille(t));
      return titres.length ? [`${MARQUEUR_REFS} ${titres.join(", ")}`] : [];
    })
    .join("\n");
}
