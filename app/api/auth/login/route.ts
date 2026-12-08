import { NextResponse } from "next/server";
import { checkPassword, startSession } from "@/lib/auth";
import { findUser } from "@/lib/db";
import { appliquerReset } from "@/lib/reset";

export const runtime = "nodejs";

export async function POST(req: Request) {
  // Mot de passe oublié : réinitialisation demandée dans les variables Railway (appliquée une seule fois).
  appliquerReset();
  const { username, password } = (await req.json()) as { username?: unknown; password?: unknown };
  const user = typeof username === "string" && username.trim() ? findUser(username.trim()) : undefined;
  if (!user || typeof password !== "string" || !password || !(checkPassword(password, user.pass_hash) || (password.trim() !== password && checkPassword(password.trim(), user.pass_hash)))) {
    return NextResponse.json({ error: "Pseudo ou mot de passe incorrect." }, { status: 401 });
  }
  await startSession(user.id);
  return NextResponse.json({ ok: true });
}
