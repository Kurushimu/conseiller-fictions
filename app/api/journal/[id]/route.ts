import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { deleteJournal, updateJournal } from "@/lib/db";
import { linkJournalAtMost } from "@/lib/tmdbLink";
import { STATUTS, type JournalInput } from "@/lib/types";

export const runtime = "nodejs";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  const body = (await req.json()) as JournalInput;
  if (!body.titre?.trim() || !STATUTS.includes(body.statut)) {
    return NextResponse.json({ error: "Titre et statut obligatoires." }, { status: 400 });
  }
  updateJournal(user.id, Number(id), body);
  await linkJournalAtMost(user.id, 8000);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  deleteJournal(user.id, Number(id));
  return NextResponse.json({ ok: true });
}
