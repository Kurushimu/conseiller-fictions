import { NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { ipDe, motDePasseValide, recupererParCode } from "@/lib/recup";

export const runtime = "nodejs";

/** Mot de passe oublié : pseudo + code de récupération + nouveau mot de passe. */
export async function POST(req: Request) {
  const { username, code, password } = (await req.json()) as { username?: unknown; code?: unknown; password?: unknown };
  if (typeof username !== "string" || !username.trim() || typeof code !== "string" || !code.trim()) {
    return NextResponse.json({ error: "Indique ton pseudo et ton code de récupération." }, { status: 400 });
  }
  if (!motDePasseValide(password)) return NextResponse.json({ error: "Mot de passe de 8 caractères minimum." }, { status: 400 });
  const r = recupererParCode(username.trim(), code, password, ipDe(req));
  if (!r.ok) return NextResponse.json({ error: r.erreur }, { status: r.statut });
  await startSession(r.userId);
  return NextResponse.json({ ok: true, code: r.code });
}
