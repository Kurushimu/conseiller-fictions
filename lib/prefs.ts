// Choix proposés dans l'écran « Configurer mon profil de goûts ».
import { PREFS_VIDES, type Prefs } from "./types";

export const SOUS_GENRES: { groupe: string; items: string[] }[] = [
  {
    groupe: "Fantasy",
    items: ["Fantasy épique", "Dark fantasy", "Grimdark", "Magie codifiée", "Progression fantasy", "Isekai", "Contes et mythologie"],
  },
  {
    groupe: "Science-fiction",
    items: ["Hard SF", "Space opera", "Space opera politique", "Cyberpunk", "Dystopie", "Post-apo et survie", "Voyage dans le temps", "Mecha"],
  },
  {
    groupe: "Action et aventure",
    items: ["Super-héros", "Action chorégraphiée", "Kaiju et monstres", "Épopée historique", "Guerre", "Heist et casse", "Aventure exploration"],
  },
  {
    groupe: "Autres",
    items: ["Thriller", "Horreur", "Polar et enquête", "Drame", "Comédie", "Romance", "Romance ado", "Dystopie ado", "Documentaire", "Stand-up"],
  },
];

export const FORMATS = [
  "Film",
  "Série live",
  "Série animée (hors Japon)",
  "Animé japonais (série)",
  "Film d'animation",
  "Roman",
  "Comics",
  "Manga",
  "Manhwa / webtoon",
  "BD franco-belge",
];

export const RYTHMES = ["indifférent", "Binge (toute la série d'un coup)", "Demi-binge (2 à 3 épisodes par semaine)", "Hebdo (un épisode par semaine)"];

const liste = (v: unknown, max = 40): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, max) : [];
const texte = (v: unknown, max = 2000): string => (typeof v === "string" ? v.slice(0, max) : "");

/** « @kuru », « letterboxd.com/kuru/films » ou « kuru » → « kuru » ; vide si invalide. */
export function pseudoLetterboxd(v: unknown): string {
  const s = texte(v, 200).trim().replace(/^@/, "").replace(/^(https?:\/\/)?(www\.)?letterboxd\.com\//i, "").replace(/\/.*$/, "");
  return /^[A-Za-z0-9_]{1,40}$/.test(s) ? s : "";
}

/** Nettoie des préférences venues du navigateur ou de la base. */
export function cleanPrefs(v: unknown): Prefs {
  if (!v || typeof v !== "object") return { ...PREFS_VIDES };
  const o = v as Record<string, unknown>;
  const aimes = liste(o.aimes);
  return {
    aimes,
    evites: liste(o.evites).filter((x) => !aimes.includes(x)),
    references: texte(o.references),
    formats: liste(o.formats),
    rythme: texte(o.rythme, 80) || "indifférent",
    refus: texte(o.refus),
    letterboxd: pseudoLetterboxd(o.letterboxd),
  };
}

export const prefsRemplies = (p: Prefs) => p.aimes.length + p.evites.length + p.formats.length > 0 || Boolean(p.references.trim() || p.refus.trim());
