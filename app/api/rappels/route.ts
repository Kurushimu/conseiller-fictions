import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { cleSuivi, marquerSuivi, oublierSuivi, recosARevoir } from "@/lib/journalOps";

export const runtime = "nodejs";

/** Recos passées pas encore notées : « Tu as regardé… ? » à la visite suivante. */
export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json(recosARevoir(user.id));
}

/** « Pas encore » : on ne la redemande plus. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { titre_vf?: unknown; tmdb_id?: unknown; tmdb_media?: unknown };
  if (typeof b.titre_vf !== "string") return NextResponse.json({ error: "Reco invalide." }, { status: 400 });
  marquerSuivi(
    user.id,
    cleSuivi({
      titre_vf: b.titre_vf,
      tmdb_id: typeof b.tmdb_id === "number" ? b.tmdb_id : null,
      tmdb_media: b.tmdb_media === "movie" || b.tmdb_media === "tv" ? b.tmdb_media : null,
    }),
    "pas_encore",
  );
  return NextResponse.json({ ok: true });
}
/** Annuler un « Pas encore ». */
export async function DELETE(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { titre_vf?: unknown; tmdb_id?: unknown; tmdb_media?: unknown };
  if (typeof b.titre_vf !== "string") return NextResponse.json({ error: "Reco invalide." }, { status: 400 });
  oublierSuivi(
    user.id,
    cleSuivi({
      titre_vf: b.titre_vf,
      tmdb_id: typeof b.tmdb_id === "number" ? b.tmdb_id : null,
      tmdb_media: b.tmdb_media === "movie" || b.tmdb_media === "tv" ? b.tmdb_media : null,
    }),
  );
  return NextResponse.json({ ok: true });
}
