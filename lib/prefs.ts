// Choix proposés dans l'écran « Configurer mon profil de goûts ».
import { PREFS_VIDES, TYPES, type Categorie, type Prefs } from "./types";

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

/** Les familles qui l'intéressent (toutes s'il n'a rien coché). */
export const categoriesActives = (p: Pick<Prefs, "categories"> | null | undefined): Categorie[] =>
  p?.categories?.length ? TOUTES.filter((c) => p.categories.includes(c)) : TOUTES;
/** Vrai s'il n'a coché qu'une partie des familles. */
export const categoriesRestreintes = (p: Pick<Prefs, "categories"> | null | undefined) => categoriesActives(p).length < TOUTES.length;

// ---------- Sous-catégories (les types du journal : Live action, Animation, Manga…) ----------

/** Une sous-catégorie s'écrit « famille:type », ex. « film:Animation ». */
export const cle = (c: Categorie, type: string) => `${c}:${type}`;
export const TOUTES_CLES = TOUTES.flatMap((c) => TYPES[c].map((t) => cle(c, t)));
const catDe = (k: string) => k.split(":")[0] as Categorie;

/** Ce qu'il accepte : pour chaque famille cochée, ses sous-catégories cochées, ou toutes s'il n'en a coché aucune. */
export function clesPermises(p: Pick<Prefs, "categories" | "types"> | null | undefined, focus: string[] = []): string[] {
  const types = p?.types ?? [];
  const base = categoriesActives(p).flatMap((c) => {
    const choisis = TYPES[c].filter((t) => types.includes(cle(c, t)));
    return (choisis.length ? choisis : TYPES[c]).map((t) => cle(c, t));
  });
  // Filtre temporaire (affiner mes goûts) : seulement à l'intérieur de ce que le profil permet.
  const f = base.filter((k) => focus.includes(k));
  return f.length ? f : base;
}

/** Ramène un type libre (« Film d'animation », « webtoon »…) à une sous-catégorie du journal. */
export function normaliserType(c: Categorie, type: string | null | undefined): string | null {
  const t = (type ?? "").toLowerCase();
  if (!t) return null;
  const exact = TYPES[c].find((x) => x.toLowerCase() === t);
  if (exact) return exact;
  const anime = /anim|dessin|cartoon/.test(t);
  if (c === "film") return anime ? "Animation" : "Live action";
  if (c === "serie") {
    if (/japon|anim[ée] ?(jap|$)|animé$/.test(t)) return "Animation japonaise";
    if (/am[ée]ric|us\b/.test(t)) return "Animation américaine";
    return anime ? "Dessin animé / autre animation" : "Live action";
  }
  if (/manhwa|webtoon|cor[ée]/.test(t)) return "Manhwa";
  if (/manga/.test(t)) return "Manga";
  if (/comic/.test(t)) return "Comics";
  if (/\bbd\b|bande dessin|franco/.test(t)) return "BD franco-belge";
  return "Roman";
}

/** Une œuvre passe-t-elle ? Sans type connu, on juge seulement sur la famille. */
export function oeuvrePermise(cles: string[], c: Categorie, type: string | null | undefined): boolean {
  const t = type && TYPES[c].includes(type) ? type : null;
  return t ? cles.includes(cle(c, t)) : cles.some((k) => catDe(k) === c);
}

const NOMS: Record<Categorie, string> = { film: "films", serie: "séries", livre: "lectures" };
/** « films (animation) et lectures (manga, manhwa) » ; null si tout est permis. */
export function decrirePerimetre(cles: string[]): string | null {
  if (TOUTES_CLES.every((k) => cles.includes(k))) return null;
  return TOUTES.filter((c) => cles.some((k) => catDe(k) === c))
    .map((c) => {
      const t = TYPES[c].filter((x) => cles.includes(cle(c, x)));
      return t.length === TYPES[c].length ? NOMS[c] : `${NOMS[c]} (${t.map((x) => x.toLowerCase()).join(", ")})`;
    })
    .join(" et ");
}

/** Liste « famille:type » venue du navigateur : seulement des clés connues. */
export const clesValides = (v: unknown): string[] => (Array.isArray(v) ? TOUTES_CLES.filter((k) => v.includes(k)) : []);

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
  const actives = categoriesActives({ categories });
  // Sous-catégories : seulement celles des familles cochées ; toutes cochées dans une famille = aucune restriction.
  const types = actives.flatMap((c) => {
    const t = clesValides(o.types).filter((k) => catDe(k) === c);
    return t.length === TYPES[c].length ? [] : t;
  });
  return {
    categories: categories.length === TOUTES.length ? [] : categories,
    types,
    aimes,
    evites: liste(o.evites).filter((x) => !aimes.includes(x)),
    references: texte(o.references),
    rythme: texte(o.rythme, 80) || "indifférent",
    refus: texte(o.refus),
    letterboxd: pseudoLetterboxd(o.letterboxd),
  };
}

export const prefsRemplies = (p: Prefs) => p.categories.length + p.types.length + p.aimes.length + p.evites.length > 0 || Boolean(p.references.trim() || p.refus.trim());
