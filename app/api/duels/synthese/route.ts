import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { etatDuels, synthese } from "@/lib/duels";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Met à jour le profil avec ce que révèlent les duels déjà joués (à partir de 10). */
export async function POST() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  if (etatDuels(user.id).repondus < 10) {
    return NextResponse.json({ error: "Joue au moins 10 duels avant de mettre à jour ton profil." }, { status: 400 });
  }
  try {
    return NextResponse.json(await synthese(user.id));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur, réessaie." }, { status: 502 });
  }
}