import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { annulerPatch, lireAnnulation, oublierSuivi } from "@/lib/journalOps";

export const runtime = "nodejs";

/** « Annuler » juste après un retour rapide ou une carte validée dans la discussion. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { annulation?: unknown; suivi?: unknown };
  const a = lireAnnulation(b.annulation);
  if (!a) return NextResponse.json({ error: "Rien à annuler." }, { status: 400 });
  const ok = annulerPatch(user.id, a);
  // La reco pourra de nouveau être proposée dans « Tu as regardé… ? ».
  if (typeof b.suivi === "string") oublierSuivi(user.id, b.suivi);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Cette entrée a changé depuis : utilise « Annuler » dans le Journal." }, { status: 409 });
}
