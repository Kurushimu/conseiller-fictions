// Modifications du journal venues d'un retour rapide (« Je l'ai vu ») ou de la discussion.
import { addJournal, dedupeJournal, deleteJournal, getDb, listJournal, updateJournal } from "./db";
import { normalize, sameTitle } from "./guardrails";
import { MOTIFS_ARRET, STATUTS, STATUTS_PARTIELS, TYPES, type Categorie, type MotifArret, type JournalEntry, type Recommendation, type Statut } from "./types";

export interface Patch {
  categorie: Categorie;
  titre: string;
  annee?: number | null;
  statut?: Statut | null;
  note?: number | null;
  progression?: string | null;
  motif_arret?: MotifArret | null;
  plu?: string | null;
  deplu?: string | null;
  tmdb_id?: number | null;
  tmdb_media?: "movie" | "tv" | null;
  /** Sous-catégorie du journal (Live action, Animation, Manga…), si on la connaît. */
  type?: string | null;
}

const joindre = (avant: string | null, ajout: string | null | undefined) => {
  const a = ajout?.trim();
  if (!a) return avant;
  if (!avant?.trim() || avant.includes(a)) return avant?.trim() ? avant : a;
  return `${avant} ; ${a}`;
};

/** L'entrée du journal qui correspond (id donné, même fiche TMDB, sinon même titre dans la catégorie). */
export function trouverEntree(journal: JournalEntry[], p: Patch, journalId?: number | null): JournalEntry | undefined {
  return (
    (journalId ? journal.find((e) => e.id === journalId) : undefined) ||
    (p.tmdb_id ? journal.find((e) => e.tmdb_id === p.tmdb_id && e.tmdb_media === p.tmdb_media) : undefined) ||
    journal.find((e) => e.categorie === p.categorie && sameTitle(e.titre, p.titre))
  );
}

/** Ajoute ou complète une entrée. Les textes « plu / déplu » s'ajoutent à l'existant au lieu de l'écraser. */
export function appliquerPatch(userId: number, p: Patch, journalId?: number | null): { id: number; ajout: boolean; titre: string } {
  const note = typeof p.note === "number" && p.note >= 0 && p.note <= 10 ? Math.round(p.note * 2) / 2 : null;
  const statut = p.statut && STATUTS.includes(p.statut) ? p.statut : null;
  const motif = p.motif_arret && p.motif_arret in MOTIFS_ARRET ? p.motif_arret : null;
  const e = trouverEntree(listJournal(userId), p, journalId);
  if (e) {
    updateJournal(userId, e.id, {
      categorie: e.categorie,
      titre: e.titre,
      type: e.type ?? (p.type && TYPES[e.categorie].includes(p.type) ? p.type : null),
      statut: statut ?? e.statut,
      progression: p.progression?.trim() || e.progression,
      // Le motif d'arrêt n'a de sens que pour un statut « vu en partie ».
      motif_arret: STATUTS_PARTIELS.includes(statut ?? e.statut) ? (motif ?? e.motif_arret ?? null) : null,
      note: note ?? e.note,
      plu: joindre(e.plu, p.plu),
      deplu: joindre(e.deplu, p.deplu),
      possede: e.possede,
      support: e.support,
      possede_detail: e.possede_detail,
      tmdb_id: e.tmdb_id ?? p.tmdb_id ?? null,
      tmdb_media: e.tmdb_id ? e.tmdb_media : (p.tmdb_media ?? null),
    });
    return { id: e.id, ajout: false, titre: e.titre };
  }
  const titre = p.annee && !/\b(19|20)\d{2}\b/.test(p.titre) ? `${p.titre.trim()} (${p.annee})` : p.titre.trim();
  const id = addJournal(userId, {
    categorie: p.categorie,
    titre,
    type: p.type && TYPES[p.categorie].includes(p.type) ? p.type : null,
    statut: statut ?? (p.categorie === "livre" ? "Lu" : "Vu"),
    progression: p.progression?.trim() || null,
    motif_arret: statut && STATUTS_PARTIELS.includes(statut) ? motif : null,
    note,
    plu: p.plu?.trim() || null,
    deplu: p.deplu?.trim() || null,
    possede: false,
    support: null,
    possede_detail: null,
    tmdb_id: p.tmdb_id ?? null,
    tmdb_media: p.tmdb_id ? (p.tmdb_media ?? null) : null,
  });
  dedupeJournal(userId);
  return { id, ajout: true, titre };
}

// ---------- Annuler une modification précise ----------

/** De quoi défaire un patch : l'entrée ajoutée (à supprimer) ou l'entrée telle qu'elle était avant. */
export interface Annulation {
  id: number;
  ajout: boolean;
  avant: JournalEntry | null;
}

/** Comme appliquerPatch, mais renvoie aussi de quoi revenir en arrière (bouton « Annuler »). */
export function appliquerPatchAnnulable(userId: number, p: Patch, journalId?: number | null) {
  const avant = trouverEntree(listJournal(userId), p, journalId) ?? null;
  const res = appliquerPatch(userId, p, journalId);
  const annulation: Annulation = { id: res.id, ajout: res.ajout, avant: avant ? { ...avant } : null };
  return { ...res, annulation };
}

/** Relit une annulation venue du navigateur : seulement des champs connus, bien typés. */
export function lireAnnulation(v: unknown): Annulation | null {
  if (!v || typeof v !== "object") return null;
  const a = v as Record<string, unknown>;
  if (typeof a.id !== "number" || typeof a.ajout !== "boolean") return null;
  if (a.ajout) return { id: a.id, ajout: true, avant: null };
  const e = a.avant as Record<string, unknown> | null;
  if (!e || typeof e !== "object" || e.id !== a.id) return null;
  const txt = (x: unknown) => (typeof x === "string" ? x : null);
  if (!["film", "serie", "livre"].includes(e.categorie as string) || !txt(e.titre) || !STATUTS.includes(e.statut as Statut)) return null;
  return {
    id: a.id,
    ajout: false,
    avant: {
      id: a.id,
      categorie: e.categorie as Categorie,
      titre: txt(e.titre)!,
      type: txt(e.type),
      statut: e.statut as Statut,
      progression: txt(e.progression),
      motif_arret: typeof e.motif_arret === "string" && e.motif_arret in MOTIFS_ARRET ? (e.motif_arret as MotifArret) : null,
      note: typeof e.note === "number" ? e.note : null,
      plu: txt(e.plu),
      deplu: txt(e.deplu),
      possede: e.possede === true,
      support: txt(e.support),
      possede_detail: txt(e.possede_detail),
      tmdb_id: typeof e.tmdb_id === "number" ? e.tmdb_id : null,
      tmdb_media: e.tmdb_media === "movie" || e.tmdb_media === "tv" ? e.tmdb_media : null,
      cadeau: e.cadeau === true,
    },
  };
}

/** Défait un patch : supprime l'entrée ajoutée, ou remet l'entrée comme avant. */
export function annulerPatch(userId: number, a: Annulation): boolean {
  if (a.ajout) {
    deleteJournal(userId, a.id);
    return true;
  }
  if (!a.avant) return false;
  const { id, tmdb_collection: _c, tmdb_checked: _k, ...input } = a.avant;
  if (!listJournal(userId).some((e) => e.id === id)) return false;
  updateJournal(userId, id, input);
  return true;
}

// ---------- Retour rapide après une reco ----------

export type Avis = "aime" | "moyen" | "pas_aime";
export const AVIS: Avis[] = ["aime", "moyen", "pas_aime"];

export const cleSuivi = (r: { tmdb_id: number | null; tmdb_media: "movie" | "tv" | null; titre_vf: string }) =>
  r.tmdb_id && r.tmdb_media ? `${r.tmdb_media}:${r.tmdb_id}` : `t:${normalize(r.titre_vf)}`;

export function marquerSuivi(userId: number, cle: string, etat: "vu" | "pas_encore" | "refuse") {
  getDb().prepare("INSERT OR REPLACE INTO reco_suivi (user_id, cle, etat) VALUES (?, ?, ?)").run(userId, cle, etat);
}

export function oublierSuivi(userId: number, cle: string) {
  getDb().prepare("DELETE FROM reco_suivi WHERE user_id = ? AND cle = ?").run(userId, cle);
}

export function enregistrerAvis(
  userId: number,
  r: Pick<Recommendation, "titre_vf" | "annee" | "tmdb_id" | "tmdb_media">,
  categorie: Categorie,
  avis: Avis,
  note: number | null,
  phrase: string | null,
) {
  const texte = phrase?.trim().slice(0, 500) || null;
  const res = appliquerPatchAnnulable(userId, {
    categorie,
    titre: r.titre_vf,
    annee: r.annee,
    statut: categorie === "livre" ? "Lu" : "Vu",
    note,
    plu: avis === "aime" ? (texte ?? "A aimé (reco du conseiller)") : avis === "moyen" && texte ? `Mitigé : ${texte}` : null,
    deplu: avis === "pas_aime" ? (texte ?? "N'a pas aimé (reco du conseiller)") : avis === "moyen" && !texte ? "Avis mitigé" : null,
    tmdb_id: r.tmdb_id,
    tmdb_media: r.tmdb_media,
  });
  const cle = cleSuivi(r);
  marquerSuivi(userId, cle, "vu");
  return { ...res, cle };
}

/**
 * Recos des 30 derniers jours (hors la dernière heure) pas encore dans le journal et pas écartées :
 * on lui demande s'il les a vues. Trois au plus, les plus récentes d'abord.
 */
export function recosARevoir(userId: number, max = 3): (Recommendation & { categorie: Categorie })[] {
  const d = getDb();
  const lignes = d
    .prepare(
      "SELECT resultat FROM reco_history WHERE user_id = ? AND created_at >= datetime('now', '-30 days') AND created_at <= datetime('now', '-1 hour') ORDER BY id DESC LIMIT 15",
    )
    .all(userId) as { resultat: string }[];
  const suivis = new Set((d.prepare("SELECT cle FROM reco_suivi WHERE user_id = ?").all(userId) as { cle: string }[]).map((x) => x.cle));
  const journal = listJournal(userId);
  const out: (Recommendation & { categorie: Categorie })[] = [];
  const vus = new Set<string>();
  for (const l of lignes) {
    let recos: Recommendation[] = [];
    try {
      recos = JSON.parse(l.resultat).recommandations ?? [];
    } catch {
      continue;
    }
    for (const r of recos) {
      const cle = cleSuivi(r);
      if (suivis.has(cle) || vus.has(cle)) continue;
      vus.add(cle);
      const categorie: Categorie = r.tmdb_media === "movie" ? "film" : r.tmdb_media === "tv" ? "serie" : /film/i.test(r.format) ? "film" : /s[ée]rie/i.test(r.format) ? "serie" : "livre";
      if (trouverEntree(journal, { categorie, titre: r.titre_vf, tmdb_id: r.tmdb_id, tmdb_media: r.tmdb_media })) continue;
      out.push({ ...r, categorie });
      if (out.length >= max) return out;
    }
  }
  return out;
}
