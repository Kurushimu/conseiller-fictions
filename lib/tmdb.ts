// Fiches et disponibilité par pays via l'API TMDB (données de dispo fournies par JustWatch).
import type { Disponibilite, Provider } from "./types";

const BASE = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";

// Tolère un espace collé par erreur avant ou après la clé dans .env.local.
const tmdbKey = () => process.env.TMDB_API_KEY?.trim() ?? "";

export function tmdbConfigured(): boolean {
  return Boolean(tmdbKey());
}

async function get<T>(pathname: string, params: Record<string, string | number | undefined> = {}): Promise<T | null> {
  const key = tmdbKey();
  if (!key) return null;
  const url = new URL(BASE + pathname);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { accept: "application/json" };
  // Jeton d'accès en lecture (long, format JWT) ou clé d'API v3 courte
  if (key.startsWith("eyJ")) headers.authorization = `Bearer ${key}`;
  else url.searchParams.set("api_key", key);
  const res = await fetch(url, { headers, next: { revalidate: 60 * 60 * 12 } });
  if (!res.ok) {
    console.warn(`TMDB ${pathname} -> ${res.status}`);
    return null;
  }
  return (await res.json()) as T;
}

interface SearchResult {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path: string | null;
  popularity: number;
}

export interface TmdbMatch {
  id: number;
  media: "movie" | "tv";
  poster: string | null;
  titre?: string;
  annee?: number | null;
}

/** Cherche l'œuvre par titre VO puis VF, en privilégiant la bonne année. */
export async function findTitle(media: "movie" | "tv", titres: string[], annee: number | null): Promise<TmdbMatch | null> {
  const yearParam = media === "movie" ? "year" : "first_air_date_year";
  for (const query of titres.filter(Boolean)) {
    for (const withYear of annee ? [true, false] : [false]) {
      const data = await get<{ results: SearchResult[] }>(`/search/${media}`, {
        query,
        language: "fr-FR",
        [yearParam]: withYear ? annee! : undefined,
      });
      const best = data?.results?.[0];
      if (best) {
        return {
          id: best.id,
          media,
          poster: best.poster_path ? `${IMG}/w342${best.poster_path}` : null,
          titre: best.title ?? best.name,
          annee: Number((best.release_date ?? best.first_air_date ?? "").slice(0, 4)) || null,
        };
      }
    }
  }
  return null;
}

/** Saga (collection TMDB) d'un film, ou null. */
export async function movieCollection(id: number): Promise<number | null> {
  const data = await get<{ belongs_to_collection: { id: number } | null }>(`/movie/${id}`);
  return data?.belongs_to_collection?.id ?? null;
}

/**
 * Rattache une entrée du journal à TMDB. Plus prudent que findTitle : le titre trouvé doit
 * vraiment ressembler à celui du journal (sinon « MCU » tomberait sur n'importe quoi).
 * « Baahubali: The Beginning (2015) » -> recherche « Baahubali: The Beginning », année 2015.
 */
export async function findJournalTitle(
  media: "movie" | "tv",
  titreJournal: string,
  ressemble: (a: string, b: string) => boolean,
): Promise<{ id: number | null; collection: number | null } | null> {
  const annee = Number(titreJournal.match(/\b(19|20)\d{2}\b/)?.[0]) || null;
  const query = titreJournal.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  if (!query) return null;
  const yearParam = media === "movie" ? "year" : "first_air_date_year";
  const saga = /\b(films|trilogie|saga|collection)\b/i.test(titreJournal);
  for (const withYear of annee ? [true, false] : [false]) {
    for (const language of ["fr-FR", "en-US"]) {
      const data = await get<{ results: SearchResult[] }>(`/search/${media}`, {
        query,
        language,
        [yearParam]: withYear ? annee! : undefined,
      });
      const hit = (data?.results ?? [])
        .slice(0, 5)
        .find((r) => [r.title, r.name, r.original_title, r.original_name].some((t) => t && ressemble(t, query)));
      if (hit) {
        if (media !== "movie") return { id: hit.id, collection: null };
        // Saga : celle du film trouvé, sinon (ou pour « … (films) ») la recherche de saga par nom.
        const propre = saga ? null : await movieCollection(hit.id);
        return { id: hit.id, collection: propre ?? (await findCollection(query)) };
      }
    }
  }
  // Pas de film précis, mais une saga au nom évident (« Narnia », « Hunger Games (films) »).
  if (media === "movie") {
    const collection = await findCollection(query);
    if (collection) return { id: null, collection };
  }
  return null;
}

const mots = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((m) => m.length > 1 && !["le", "la", "les", "the", "de", "des", "du", "of"].includes(m));

/** Saga TMDB dont le nom contient tous les mots du titre (« Narnia » -> « Le Monde de Narnia - Saga »). */
async function findCollection(query: string): Promise<number | null> {
  const voulu = mots(query);
  if (!voulu.length) return null;
  const data = await get<{ results: { id: number; name: string; original_name?: string }[] }>("/search/collection", { query, language: "fr-FR" });
  const hit = (data?.results ?? []).slice(0, 3).find((c) => [c.name, c.original_name].some((n) => n && voulu.every((m) => mots(n).includes(m))));
  return hit?.id ?? null;
}

interface ProviderRaw {
  provider_name: string;
  logo_path: string | null;
}

export async function watchProviders(media: "movie" | "tv", id: number): Promise<Disponibilite | null> {
  const region = process.env.WATCH_REGION || "BE";
  const data = await get<{ results: Record<string, { link?: string; flatrate?: ProviderRaw[]; rent?: ProviderRaw[]; buy?: ProviderRaw[] }> }>(
    `/${media}/${id}/watch/providers`,
  );
  if (!data) return null;
  const r = data.results?.[region];
  const map = (list?: ProviderRaw[]): Provider[] =>
    (list ?? []).map((p) => ({ nom: p.provider_name, logo: p.logo_path ? `${IMG}/w92${p.logo_path}` : null }));
  return { lien: r?.link ?? null, abonnement: map(r?.flatrate), location: map(r?.rent), achat: map(r?.buy) };
}

/** Affiche d'une fiche déjà connue (pour les duels entre œuvres du journal). */
export async function posterOf(media: "movie" | "tv", id: number): Promise<string | null> {
  const d = await get<{ poster_path: string | null }>(`/${media}/${id}`, { language: "fr-FR" });
  return d?.poster_path ? `${IMG}/w342${d.poster_path}` : null;
}

/** Saisons d'une série (hors épisodes spéciaux), pour saisir la progression. */
export async function tvSeasons(id: number): Promise<{ saison: number; episodes: number }[]> {
  const d = await get<{ seasons?: { season_number: number; episode_count: number }[] }>(`/tv/${id}`, { language: "fr-FR" });
  return (d?.seasons ?? []).filter((s) => s.season_number > 0).map((s) => ({ saison: s.season_number, episodes: s.episode_count }));
}
