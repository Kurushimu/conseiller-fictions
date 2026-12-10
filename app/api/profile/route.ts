import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { getProfile, listJournal, saveProfile } from "@/lib/db";
import { cleanPrefs } from "@/lib/prefs";
import { referencesFiltrees } from "@/lib/references";
import type { Profile } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const profil = getProfile(user.id);
  // Les références affichées suivent les familles cochées (films, séries, livres).
  const prefs = { ...profil.prefs, references: referencesFiltrees(profil.prefs, listJournal(user.id)) };
  return NextResponse.json({ ...profil, prefs, username: user.username });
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
