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
