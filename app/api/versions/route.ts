import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { listVersions, restaurerVersion } from "@/lib/db";

export const runtime = "nodejs";

/** Versions précédentes du journal (sauvegardées automatiquement avant chaque modification). */
export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json(listVersions(user.id));
}

/** « Annuler » : remet le journal dans l'état d'une version. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (typeof id !== "number") return NextResponse.json({ error: "Version invalide." }, { status: 400 });
  const nb = restaurerVersion(user.id, id);
  if (nb === null) return NextResponse.json({ error: "Version introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true, nb });
}
