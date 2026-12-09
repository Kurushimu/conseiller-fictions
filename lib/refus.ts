// Recos refusées avec une raison : elles ne reviennent plus, et le conseiller en tire des leçons.
import { getDb } from "./db";
import { sameTitle } from "./guardrails";
import { cleSuivi, marquerSuivi, oublierSuivi } from "./journalOps";
import { RAISONS_REFUS, type Categorie, type RaisonRefus, type Recommendation, type Refus } from "./types";

/** « Pas le mood » n'est pas un rejet de l'œuvre : elle peut revenir après ce délai. */
export const JOURS_PAS_MOOD = 60;

export function enregistrerRefus(
  userId: number,
  r: Pick<Recommendation, "titre_vf" | "tmdb_id" | "tmdb_media" | "sous_genres">,
  categorie: Categorie,
  raison: RaisonRefus,
  phrase: string | null,
) {
  const cle = cleSuivi(r);
  const d = getDb();
  // Un seul refus par œuvre : le dernier remplace le précédent.
  d.prepare("DELETE FROM reco_refus WHERE user_id = ? AND cle = ?").run(userId, cle);
  d.prepare("INSERT INTO reco_refus (user_id, cle, categorie, titre, sous_genres, raison, phrase) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    userId,
    cle,
    categorie,
    r.titre_vf.slice(0, 300),
    JSON.stringify((r.sous_genres ?? []).slice(0, 8).map((g) => String(g).slice(0, 60))),
    raison,
    phrase?.trim().slice(0, 300) || null,
  );
  // On ne lui demandera pas « Tu as regardé… ? » pour une reco refusée.
  marquerSuivi(userId, cle, "refuse");
  return cle;
}

/** Les refus, du plus récent au plus ancien. */
export function listRefus(userId: number, max = 40): Refus[] {
  const rows = getDb()
    .prepare("SELECT titre, categorie, sous_genres, raison, phrase, cle, created_at FROM reco_refus WHERE user_id = ? ORDER BY id DESC LIMIT ?")
    .all(userId, max) as unknown as (Omit<Refus, "sous_genres"> & { sous_genres: string })[];
  return rows.map((r) => {
    let sg: string[] = [];
    try {
      sg = JSON.parse(r.sous_genres);
    } catch {
      // illisible : sans sous-genres
    }
    return { ...r, raison: r.raison in RAISONS_REFUS ? r.raison : "autre", sous_genres: sg };
  });
}

export function annulerRefus(userId: number, cle: string) {
  getDb().prepare("DELETE FROM reco_refus WHERE user_id = ? AND cle = ?").run(userId, cle);
  oublierSuivi(userId, cle);
}

const ageJours = (createdAt: string, maintenant: number) => (maintenant - Date.parse(createdAt.replace(" ", "T") + "Z")) / 86400_000;

/** Raison d'écarter une reco déjà refusée, ou null. */
export function refusBloquant(
  r: { titre_vf: string; titre_vo: string; tmdb_id: number | null; tmdb_media: "movie" | "tv" | null },
  refus: Refus[],
  maintenant = Date.now(),
): string | null {
  const cle = r.tmdb_id && r.tmdb_media ? `${r.tmdb_media}:${r.tmdb_id}` : null;
  for (const x of refus) {
    const meme = (cle && x.cle === cle) || sameTitle(x.titre, r.titre_vf) || (r.titre_vo && sameTitle(x.titre, r.titre_vo));
    if (!meme) continue;
    if (x.raison === "pas_mood" && ageJours(x.created_at, maintenant) > JOURS_PAS_MOOD) continue;
    return `déjà refusée (${RAISONS_REFUS[x.raison].toLowerCase()})`;
  }
  return null;
}

/** Les refus qui comptent encore (un « pas le mood » expire au bout de JOURS_PAS_MOOD jours). */
export function refusActifs(userId: number, maintenant = Date.now()): Refus[] {
  return listRefus(userId).filter((x) => x.raison !== "pas_mood" || ageJours(x.created_at, maintenant) <= JOURS_PAS_MOOD);
}
