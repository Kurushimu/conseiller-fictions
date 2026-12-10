import type { Recommendation } from "./types";

// Plateformes proposées dans le profil, avec les mots qui les reconnaissent dans les noms TMDB.
export const PLATEFORMES: { nom: string; mots: string[] }[] = [
  { nom: "Netflix", mots: ["netflix"] },
  { nom: "Prime Video", mots: ["amazon prime", "prime video"] },
  { nom: "Disney+", mots: ["disney"] },
  { nom: "Apple TV+", mots: ["apple tv"] },
  { nom: "HBO Max", mots: ["hbo", "max"] },
  { nom: "Paramount+", mots: ["paramount"] },
  { nom: "Streamz", mots: ["streamz"] },
  { nom: "Crunchyroll", mots: ["crunchyroll"] },
  { nom: "RTBF Auvio", mots: ["auvio"] },
  { nom: "VRT MAX", mots: ["vrt"] },
  { nom: "Pickx (Proximus)", mots: ["pickx", "proximus"] },
];

export function isMine(providerName: string, mine: string[]): boolean {
  const n = providerName.toLowerCase();
  return PLATEFORMES.some((p) => mine.includes(p.nom) && p.mots.some((m) => (m === "max" ? /\bmax\b/.test(n) : n.includes(m))));
}

/** Filtre « seulement sur mes plateformes » : raison d'écarter une reco, ou null. Sans donnée de dispo, on la garde. */
export function horsPlateformes(r: Pick<Recommendation, "dispo" | "tmdb_id">, categorie: string, mine: string[]): string | null {
  if (categorie === "livre" || !r.tmdb_id || !r.dispo) return null;
  if (r.dispo.abonnement.some((p) => isMine(p.nom, mine))) return null;
  return `pas inclus dans tes abonnements (${mine.join(", ")})`;
}
