import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { addJournal, listJournal } from "@/lib/db";
import { linkJournalAtMost } from "@/lib/tmdbLink";
import { STATUTS, type JournalInput } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json(listJournal(user.id));
}

export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json()) as JournalInput;
  if (!body.titre?.trim() || !["film", "serie", "livre"].includes(body.categorie) || !STATUTS.includes(body.statut)) {
    return NextResponse.json({ error: "Titre, catégorie et statut sont obligatoires." }, { status: 400 });
  }
  const id = addJournal(user.id, { ...body, titre: body.titre.trim() });
  await linkJournalAtMost(user.id, 8000);
  return NextResponse.json({ id });
}
