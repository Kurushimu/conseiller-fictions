import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { arreterPartage, nouveauPartage, tokenPartage } from "@/lib/partage";

export const runtime = "nodejs";

const reponse = (token: string | null) => NextResponse.json({ token, chemin: token ? `/liste/${token}` : null });

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return reponse(tokenPartage(user.id));
}

/** Crée le lien de partage, ou le remplace par un nouveau. */
export async function POST() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return reponse(nouveauPartage(user.id));
}

/** Désactive le lien. */
export async function DELETE() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  arreterPartage(user.id);
  return reponse(null);
}
