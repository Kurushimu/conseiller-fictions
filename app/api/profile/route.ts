import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { getProfile, saveProfile } from "@/lib/db";
import { cleanPrefs } from "@/lib/prefs";
import type { Profile } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json({ ...getProfile(user.id), username: user.username });
}

export async function PUT(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json()) as Profile;
  saveProfile(user.id, {
    texte: (body.texte ?? "").slice(0, 8000),
    plateformes: Array.isArray(body.plateformes) ? body.plateformes : [],
    langue: body.langue ?? "indifférent",
    prefs: cleanPrefs(body.prefs),
  });
  return NextResponse.json({ ok: true });
}
