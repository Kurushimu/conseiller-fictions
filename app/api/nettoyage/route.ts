import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { candidatsNettoyage, nettoyer } from "@/lib/nettoyage";

export const runtime = "nodejs";

/** Aperçu des entrées ajoutées par l'ancien jeu de duels. */
export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json(candidatsNettoyage(user.id));
}

/** Retire les entrées cochées (et seulement parmi l'aperçu) ; une liste vide = tout garder. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { ids?: unknown };
  const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is number => typeof x === "number") : [];
  return NextResponse.json({ retires: nettoyer(user.id, ids) });
}