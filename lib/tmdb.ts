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
        return { id: best.id, media, poster: best.poster_path ? `${IMG}/w342${best.poster_path}` : null };
      }
    }
  }
  return null;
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
