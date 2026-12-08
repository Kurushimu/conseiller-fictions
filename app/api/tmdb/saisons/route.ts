import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { tvSeasons } from "@/lib/tmdb";

export const runtime = "nodejs";

/** Saisons d'une série TMDB (numéro + nombre d'épisodes), pour saisir la progression. */
export async function GET(req: Request) {
  const { denied } = await requireUser();
  if (denied) return denied;
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json([]);
  return NextResponse.json(await tvSeasons(id).catch(() => []));
}