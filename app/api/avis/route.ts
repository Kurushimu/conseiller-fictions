import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { AVIS, enregistrerAvis, type Avis } from "@/lib/journalOps";
import { linkJournalAtMost } from "@/lib/tmdbLink";
import type { Categorie } from "@/lib/types";

export const runtime = "nodejs";

/** Retour rapide « Je l'ai vu » sur une reco : 👍 / 😐 / 👎, note facultative, une phrase. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as {
    reco?: { titre_vf?: unknown; annee?: unknown; tmdb_id?: unknown; tmdb_media?: unknown };
    categorie?: unknown;
    avis?: unknown;
    note?: unknown;
    phrase?: unknown;
  };
  const r = b.reco;
  if (!r || typeof r.titre_vf !== "string" || !r.titre_vf.trim() || !AVIS.includes(b.avis as Avis) || !["film", "serie", "livre"].includes(b.categorie as string)) {
    return NextResponse.json({ error: "Retour invalide." }, { status: 400 });
  }
  const res = enregistrerAvis(
    user.id,
    {
      titre_vf: r.titre_vf.trim().slice(0, 300),
      annee: typeof r.annee === "number" ? r.annee : null,
      tmdb_id: typeof r.tmdb_id === "number" ? r.tmdb_id : null,
      tmdb_media: r.tmdb_media === "movie" || r.tmdb_media === "tv" ? r.tmdb_media : null,
    },
    b.categorie as Categorie,
    b.avis as Avis,
    typeof b.note === "number" ? b.note : null,
    typeof b.phrase === "string" ? b.phrase : null,
  );
  await linkJournalAtMost(user.id, 5000);
  return NextResponse.json(res);
}