// Choix proposés dans l'écran « Configurer mon profil de goûts ».
import { PREFS_VIDES, type Categorie, type Prefs } from "./types";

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

/** Les grandes familles qu'on peut cocher (au moins une ; rien de coché = tout). */
export const CATEGORIES: { cat: Categorie; label: string; emoji: string }[] = [
  { cat: "film", label: "Films", emoji: "🎬" },
  { cat: "serie", label: "Séries", emoji: "📺" },
  { cat: "livre", label: "Livres, BD, manga", emoji: "📚" },
];
const TOUTES: Categorie[] = CATEGORIES.map((c) => c.cat);

export const FORMATS_PAR_CAT: Record<Categorie, string[]> = {
  film: ["Film", "Film d'animation"],
  serie: ["Série live", "Série animée (hors Japon)", "Animé japonais (série)"],
  livre: ["Roman", "Comics", "Manga", "Manhwa / webtoon", "BD franco-belge"],
};
export const FORMATS = TOUTES.flatMap((c) => FORMATS_PAR_CAT[c]);

/** Les familles qui l'intéressent (toutes s'il n'a rien coché). */
export const categoriesActives = (p: Pick<Prefs, "categories"> | null | undefined): Categorie[] =>
  p?.categories?.length ? TOUTES.filter((c) => p.categories.includes(c)) : TOUTES;
/** Vrai s'il n'a coché qu'une partie des familles. */
export const categoriesRestreintes = (p: Pick<Prefs, "categories"> | null | undefined) => categoriesActives(p).length < TOUTES.length;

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
  const categories = TOUTES.filter((c) => liste(o.categories).includes(c));
  // Les formats fins d'une famille décochée n'ont plus de sens : on les oublie.
  const permis = new Set(categoriesActives({ categories }).flatMap((c) => FORMATS_PAR_CAT[c]));
  return {
    categories: categories.length === TOUTES.length ? [] : categories,
    aimes,
    evites: liste(o.evites).filter((x) => !aimes.includes(x)),
    references: texte(o.references),
    formats: liste(o.formats).filter((f) => permis.has(f) || !FORMATS.includes(f)),
    rythme: texte(o.rythme, 80) || "indifférent",
    refus: texte(o.refus),
    letterboxd: pseudoLetterboxd(o.letterboxd),
  };
}

export const prefsRemplies = (p: Prefs) => p.categories.length + p.aimes.length + p.evites.length + p.formats.length > 0 || Boolean(p.references.trim() || p.refus.trim());
