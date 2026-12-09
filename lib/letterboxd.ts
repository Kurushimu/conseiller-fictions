// Intégration Letterboxd sans l'API officielle (réservée à quelques partenaires) :
// 1. import de l'export de compte (ZIP ou CSV : watched, ratings, diary, watchlist) ;
// 2. synchronisation par le flux RSS public du profil (letterboxd.com/<pseudo>/rss/),
//    qui donne directement l'identifiant TMDB de chaque film.
import { addJournal, getDb, listJournal, sauvegarderJournal } from "./db";
import { sameTitle } from "./guardrails";
import { pseudoLetterboxd } from "./prefs";
import { readZip } from "./zip";

export interface FilmLb {
  titre: string;
  annee: number | null;
  statut: "Vu" | "À voir / lire";
  note: number | null; // sur 10
  revu: boolean;
  tmdb_id: number | null;
}

// ---------- CSV ----------

/** Lecteur CSV (guillemets, virgules et retours à la ligne dans les champs). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head, ...data] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  return data.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const RANG = { "À voir / lire": 1, Vu: 2 } as const;

/** Fusionne les fichiers de l'export en une ligne par film (clé : titre + année). */
export function filmsFromExport(files: { name: string; text: string }[]): FilmLb[] {
  const films = new Map<string, FilmLb>();
  const get = (r: Record<string, string>): FilmLb | null => {
    const titre = r["Name"];
    if (!titre) return null;
    const annee = Number(r["Year"]) || null;
    const k = `${titre.toLowerCase()}|${annee ?? ""}`;
    let f = films.get(k);
    if (!f) {
      f = { titre, annee, statut: "À voir / lire", note: null, revu: false, tmdb_id: null };
      films.set(k, f);
    }
    return f;
  };
  // Ordre : la watchlist d'abord, pour qu'un film vu ensuite passe bien en « Vu ».
  const ordre = ["watchlist.csv", "watched.csv", "diary.csv", "ratings.csv"];
  const utiles = files
    .map((f) => ({ ...f, chemin: f.name.replace(/\\/g, "/").toLowerCase() }))
    // ignore deleted/, orphaned/, lists/, likes/ (le ZIP peut aussi tout ranger dans un dossier racine)
    .filter((f) => !/(^|\/)(deleted|orphaned|lists|likes)\//.test(f.chemin))
    .map((f) => ({ ...f, base: f.chemin.split("/").pop()! }))
    .filter((f) => ordre.includes(f.base.toLowerCase()))
    .sort((a, b) => ordre.indexOf(a.base.toLowerCase()) - ordre.indexOf(b.base.toLowerCase()));
  for (const file of utiles) {
    const kind = file.base.toLowerCase();
    for (const r of parseCsv(file.text)) {
      const f = get(r);
      if (!f) continue;
      if (kind !== "watchlist.csv") f.statut = "Vu";
      const rating = Number(r["Rating"]);
      if (rating > 0) f.note = rating * 2;
      if (r["Rewatch"]?.toLowerCase() === "yes") f.revu = true;
    }
  }
  return [...films.values()];
}

/** Accepte le ZIP d'export tel quel, ou un ou plusieurs CSV. */
export function filmsFromUpload(uploads: { name: string; data: Buffer }[]): FilmLb[] {
  const files: { name: string; text: string }[] = [];
  for (const u of uploads) {
    if (u.name.toLowerCase().endsWith(".zip")) {
      for (const e of readZip(u.data)) files.push({ name: e.name, text: e.data.toString("utf8") });
    } else files.push({ name: u.name.split(/[\\/]/).pop()!, text: u.data.toString("utf8") });
  }
  return filmsFromExport(files);
}

// ---------- RSS ----------

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`));
  return m ? m[1].trim() : null;
};

/** Films du flux RSS (les listes, sans titre de film, sont ignorées). */
export function filmsFromRss(xml: string): FilmLb[] {
  const films: FilmLb[] = [];
  for (const item of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const titre = tag(item, "letterboxd:filmTitle");
    if (!titre) continue;
    const rating = Number(tag(item, "letterboxd:memberRating"));
    films.push({
      titre: titre.replace(/&amp;/g, "&").replace(/&#039;|&apos;/g, "'").replace(/&quot;/g, '"'),
      annee: Number(tag(item, "letterboxd:filmYear")) || null,
      statut: "Vu",
      note: rating > 0 ? rating * 2 : null,
      revu: tag(item, "letterboxd:rewatch")?.toLowerCase() === "yes",
      tmdb_id: Number(tag(item, "tmdb:movieId")) || null,
    });
  }
  return films;
}

export async function fetchRss(pseudo: string): Promise<FilmLb[]> {
  const clean = pseudoLetterboxd(pseudo);
  if (!clean) throw new Error("Pseudo Letterboxd invalide.");
  const res = await fetch(`https://letterboxd.com/${clean}/rss/`, { headers: { accept: "application/rss+xml" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (res.status === 404) throw new Error(`Profil Letterboxd « ${clean} » introuvable (ou privé).`);
  if (!res.ok) throw new Error(`Letterboxd ne répond pas (${res.status}), réessaie plus tard.`);
  return filmsFromRss(await res.text());
}

// ---------- Import dans le journal ----------

/**
 * Ajoute les films au journal, ou complète l'entrée existante (même fiche TMDB, ou même titre
 * et même année) : « À voir » passe en « Vu », une note manquante est ajoutée. Rien n'est rétrogradé.
 */
export function importFilms(userId: number, films: FilmLb[]): { ajoutes: number; completes: number; inchanges: number } {
  const journal = listJournal(userId).filter((e) => e.categorie === "film");
  const d = getDb();
  let ajoutes = 0;
  let completes = 0;
  let inchanges = 0;
  // Une seule version « avant import », prise juste avant la première vraie modification.
  let sauve = false;
  const sauver = () => {
    if (!sauve) sauvegarderJournal(userId, "Import Letterboxd", true);
    sauve = true;
  };
  for (const f of films) {
    const anneeDe = (t: string) => Number(t.match(/\b(19|20)\d{2}\b/)?.[0]) || null;
    const e =
      (f.tmdb_id && journal.find((j) => j.tmdb_id === f.tmdb_id)) ||
      journal.find((j) => sameTitle(j.titre, f.titre) && (!f.annee || !anneeDe(j.titre) || anneeDe(j.titre) === f.annee));
    if (!e) {
      const entree = {
        categorie: "film" as const,
        titre: f.annee ? `${f.titre} (${f.annee})` : f.titre,
        type: null,
        statut: f.statut,
        progression: f.revu ? "Revu" : null,
        note: f.note,
        plu: null,
        deplu: null,
        possede: false,
        support: null,
        possede_detail: null,
        tmdb_id: f.tmdb_id,
        tmdb_media: f.tmdb_id ? ("movie" as const) : null,
      };
      sauver();
      journal.push({ ...entree, id: addJournal(userId, entree) });
      ajoutes++;
      continue;
    }
    const statut = (RANG[f.statut] ?? 0) > (RANG[e.statut as keyof typeof RANG] ?? 99) ? f.statut : e.statut;
    const note = e.note ?? f.note;
    const tmdb = e.tmdb_id ?? f.tmdb_id;
    if (statut === e.statut && note === e.note && tmdb === e.tmdb_id) {
      inchanges++;
      continue;
    }
    sauver();
    d.prepare("UPDATE journal SET statut = ?, note = ?, tmdb_id = ?, tmdb_media = COALESCE(tmdb_media, ?), updated_at = datetime('now') WHERE id = ?").run(
      statut,
      note,
      tmdb,
      tmdb ? "movie" : null,
      e.id,
    );
    Object.assign(e, { statut, note, tmdb_id: tmdb });
    completes++;
  }
  return { ajoutes, completes, inchanges };
}

// ---------- Synchronisation automatique ----------

const derniereSync = new Map<number, number>();
const SIX_HEURES = 6 * 3600 * 1000;

/**
 * Relit le flux RSS et importe les nouveautés. Sans `force`, ne fait rien si la dernière
 * synchro a moins de 6 h (le flux ne contient que les ~50 dernières activités de toute façon).
 */
export async function syncLetterboxd(userId: number, pseudo: string, force = false) {
  if (!force && Date.now() - (derniereSync.get(userId) ?? 0) < SIX_HEURES) return null;
  derniereSync.set(userId, Date.now());
  const films = await fetchRss(pseudo);
  return { lus: films.length, ...importFilms(userId, films) };
}