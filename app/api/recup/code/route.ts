import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { checkPassword } from "@/lib/auth";
import { findUser } from "@/lib/db";
import { estAdminReset, etatCode, genererCode } from "@/lib/recup";

export const runtime = "nodejs";

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json({ ...etatCode(user.id), admin: estAdminReset(user.username) });
}

/** Génère un nouveau code de récupération (demande le mot de passe actuel). */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { password } = (await req.json()) as { password?: unknown };
  const u = findUser(user.username);
  if (!u || typeof password !== "string" || !checkPassword(password, u.pass_hash)) {
    return NextResponse.json({ error: "Mot de passe actuel incorrect." }, { status: 403 });
  }
  return NextResponse.json({ code: genererCode(user.id) });
}
