import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { annulerRefus, enregistrerRefus, listRefus } from "@/lib/refus";
import { RAISONS_REFUS, type Categorie, type RaisonRefus } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json(listRefus(user.id, 100));
}

/** « Pas pour moi » sur une reco, avec une raison. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as {
    reco?: { titre_vf?: unknown; tmdb_id?: unknown; tmdb_media?: unknown; sous_genres?: unknown };
    categorie?: unknown;
    raison?: unknown;
    phrase?: unknown;
  };
  const r = b.reco;
  if (!r || typeof r.titre_vf !== "string" || !r.titre_vf.trim() || !(typeof b.raison === "string" && b.raison in RAISONS_REFUS)) {
    return NextResponse.json({ error: "Refus invalide." }, { status: 400 });
  }
  if (!["film", "serie", "livre"].includes(b.categorie as string)) return NextResponse.json({ error: "Catégorie invalide." }, { status: 400 });
  const cle = enregistrerRefus(
    user.id,
    {
      titre_vf: r.titre_vf.trim(),
      tmdb_id: typeof r.tmdb_id === "number" ? r.tmdb_id : null,
      tmdb_media: r.tmdb_media === "movie" || r.tmdb_media === "tv" ? r.tmdb_media : null,
      sous_genres: Array.isArray(r.sous_genres) ? r.sous_genres.filter((g): g is string => typeof g === "string") : [],
    },
    b.categorie as Categorie,
    b.raison as RaisonRefus,
    typeof b.phrase === "string" ? b.phrase : null,
  );
  return NextResponse.json({ ok: true, cle });
}

/** Retirer un refus (« finalement, si »). */
export async function DELETE(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { cle } = (await req.json().catch(() => ({}))) as { cle?: unknown };
  if (typeof cle !== "string") return NextResponse.json({ error: "Refus invalide." }, { status: 400 });
  annulerRefus(user.id, cle);
  return NextResponse.json({ ok: true });
}
