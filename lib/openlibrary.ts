// Fiches de livres, comics et mangas via Open Library (gratuit, sans clé) : couverture, auteurs, pages.
// API : https://openlibrary.org/dev/docs/api/search — couvertures : https://openlibrary.org/dev/docs/api/covers
import { closeTitle } from "./guardrails";

const SEARCH = "https://openlibrary.org/search.json";
const FIELDS = "key,title,author_name,first_publish_year,cover_i,number_of_pages_median,edition_count";
// Open Library demande un User-Agent qui identifie l'application.
const UA = "Flair/0.1 (prototype de recommandation de lectures)";

export interface FicheLivre {
  cle: string; // « /works/OL123W »
  titre: string;
  auteurs: string[];
  annee: number | null;
  couverture: string | null;
  pages: number | null;
  lien: string;
}

interface Doc {
  key: string;
  title: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  number_of_pages_median?: number;
  edition_count?: number;
}

export const couverture = (id: number, taille: "S" | "M" | "L" = "M") => `https://covers.openlibrary.org/b/id/${id}-${taille}.jpg`;

const memePersonne = (a: string, b: string) => {
  const nom = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z]+/).filter((m) => m.length > 2);
  const x = nom(a);
  return nom(b).some((m) => x.includes(m));
};

/** Choisit le meilleur résultat : titre ressemblant, bon auteur si connu, avec couverture, le plus édité. */
export function choisir(docs: Doc[], titres: string[], auteur: string | null): Doc | null {
  const ok = docs.filter((d) => titres.some((t) => t && closeTitle(d.title, t)));
  const bonAuteur = auteur ? ok.filter((d) => (d.author_name ?? []).some((a) => memePersonne(a, auteur))) : ok;
  const pool = bonAuteur.length ? bonAuteur : auteur ? [] : ok;
  if (!pool.length) return null;
  return [...pool].sort((a, b) => Number(Boolean(b.cover_i)) - Number(Boolean(a.cover_i)) || (b.edition_count ?? 0) - (a.edition_count ?? 0))[0];
}

export function toFiche(d: Doc): FicheLivre {
  return {
    cle: d.key,
    titre: d.title,
    auteurs: (d.author_name ?? []).slice(0, 3),
    annee: d.first_publish_year ?? null,
    couverture: d.cover_i ? couverture(d.cover_i) : null,
    pages: d.number_of_pages_median ?? null,
    lien: `https://openlibrary.org${d.key}`,
  };
}

async function chercher(params: Record<string, string>): Promise<Doc[]> {
  const url = new URL(SEARCH);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("fields", FIELDS);
  url.searchParams.set("limit", "8");
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": UA },
    signal: AbortSignal.timeout(5000),
    next: { revalidate: 60 * 60 * 24 },
  } as RequestInit);
  if (!res.ok) {
    console.warn(`Open Library -> ${res.status}`);
    return [];
  }
  return ((await res.json()) as { docs?: Doc[] }).docs ?? [];
}

/** Cherche une lecture par titre VO puis VF (avec l'auteur s'il est connu). Null si rien de fiable. */
export async function findBook(titres: string[], auteur: string | null): Promise<FicheLivre | null> {
  const propres = [...new Set(titres.map((t) => t?.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean))];
  for (const titre of propres) {
    const docs = await chercher(auteur ? { title: titre, author: auteur } : { title: titre });
    const hit = choisir(docs, propres, auteur) ?? (auteur ? choisir(await chercher({ title: titre }), propres, auteur) : null);
    if (hit) return toFiche(hit);
  }
  return null;
}
