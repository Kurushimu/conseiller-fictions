// Section « Ses refus » du contexte envoyé au conseiller (fonction pure, testable sans serveur).
import { RAISONS_REFUS, type Refus } from "./types";

export function sectionRefus(refus: Refus[]): string[] {
  if (!refus.length) return [];
  const out = ["# Ses refus (recos qu'il a écartées, de la plus récente à la plus ancienne)"];
  for (const r of refus) {
    const sg = r.sous_genres.length ? ` [${r.sous_genres.join(", ")}]` : "";
    out.push(`- ${r.titre}${sg} : ${RAISONS_REFUS[r.raison]}${r.phrase ? ` (« ${r.phrase} »)` : ""}`);
  }
  out.push("");
  return out;
}
