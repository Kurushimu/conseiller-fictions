import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { getProfile, saveProfile } from "@/lib/db";
import { syncLetterboxd } from "@/lib/letterboxd";
import { pseudoLetterboxd } from "@/lib/prefs";
import { linkJournal } from "@/lib/tmdbLink";

export const runtime = "nodejs";

/** Synchronise le flux RSS public ; enregistre le pseudo s'il est fourni. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { pseudo?: unknown };
  const profil = getProfile(user.id);
  const pseudo = body.pseudo !== undefined ? pseudoLetterboxd(body.pseudo) : profil.prefs.letterboxd;
  if (!pseudo) return NextResponse.json({ error: "Indique ton pseudo Letterboxd (celui de letterboxd.com/pseudo)." }, { status: 400 });
  try {
    const res = await syncLetterboxd(user.id, pseudo, true);
    if (pseudo !== profil.prefs.letterboxd) saveProfile(user.id, { ...profil, prefs: { ...profil.prefs, letterboxd: pseudo } });
    linkJournal(user.id).catch((e) => console.error("Rattachement TMDB après synchro :", e));
    return NextResponse.json({ pseudo, ...res });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Synchro impossible." }, { status: 502 });
  }
}