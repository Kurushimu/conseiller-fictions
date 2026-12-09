import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { appliquerPatchAnnulable } from "@/lib/journalOps";
import { linkJournalAtMost } from "@/lib/tmdbLink";
import { STATUTS, type Categorie, type MotifArret, type Statut } from "@/lib/types";

export const runtime = "nodejs";

const texte = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Applique UNE carte validée par l'utilisateur dans la discussion. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const a = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const categorie = a.categorie as Categorie;
  const titre = texte(a.titre, 300);
  if (!titre || !["film", "serie", "livre"].includes(categorie)) return NextResponse.json({ error: "Carte invalide." }, { status: 400 });
  const res = appliquerPatchAnnulable(
    user.id,
    {
      categorie,
      titre,
      annee: typeof a.annee === "number" ? a.annee : null,
      statut: STATUTS.includes(a.statut as Statut) ? (a.statut as Statut) : null,
      note: typeof a.note === "number" ? a.note : null,
      progression: texte(a.progression, 200),
      motif_arret: a.motif_arret === "decroche" || a.motif_arret === "pas_aime" ? (a.motif_arret as MotifArret) : null,
      plu: texte(a.plu),
      deplu: texte(a.deplu),
      tmdb_id: typeof a.tmdb_id === "number" ? a.tmdb_id : null,
      tmdb_media: a.tmdb_media === "movie" || a.tmdb_media === "tv" ? a.tmdb_media : null,
    },
    // « modifier » vise une entrée précise, vérifiée côté serveur (elle doit appartenir à l'utilisateur).
    a.op === "modifier" && typeof a.journal_id === "number" ? a.journal_id : null,
  );
  await linkJournalAtMost(user.id, 4000);
  return NextResponse.json(res);
}