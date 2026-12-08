import { NextResponse } from "next/server";
import { checkPassword, startSession } from "@/lib/auth";
import { findUser } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { username, password } = (await req.json()) as { username?: string; password?: string };
  const user = username ? findUser(username.trim()) : undefined;
  if (!user || !password || !checkPassword(password, user.pass_hash)) {
    return NextResponse.json({ error: "Pseudo ou mot de passe incorrect." }, { status: 401 });
  }
  await startSession(user.id);
  return NextResponse.json({ ok: true });
}
