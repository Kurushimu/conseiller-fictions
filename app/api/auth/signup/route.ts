import { NextResponse } from "next/server";
import { hashPassword, startSession, validInviteCode } from "@/lib/auth";
import { createUser, findUser } from "@/lib/db";
import { importSeed } from "@/lib/seedData";
import { linkJournal } from "@/lib/tmdbLink";
import { genererCode } from "@/lib/recup";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { username, password, invite } = (await req.json()) as { username?: unknown; password?: unknown; invite?: unknown };
  if (!validInviteCode(invite)) {
    return NextResponse.json({ error: "Code d'invitation incorrect." }, { status: 403 });
  }
  const name = typeof username === "string" ? username.trim() : "";
  if (!/^[\p{L}\p{N}_.-]{2,30}$/u.test(name)) {
    return NextResponse.json({ error: "Pseudo de 2 à 30 caractères, sans espace." }, { status: 400 });
  }
  if (typeof password !== "string" || password.length < 8) {
    return NextResponse.json({ error: "Mot de passe de 8 caractères minimum." }, { status: 400 });
  }
  if (findUser(name)) return NextResponse.json({ error: "Ce pseudo est déjà pris." }, { status: 409 });
  const id = createUser(name, hashPassword(password));
  // En ligne : le compte nommé dans SEED_USERNAME récupère d'office le journal de data/seed.json.
  const seedUser = process.env.SEED_USERNAME?.trim();
  if (seedUser && seedUser.toLowerCase() === name.toLowerCase()) {
    importSeed(id);
    // Rattachement TMDB en arrière-plan : il est aussi refait avant chaque demande.
    linkJournal(id).catch((err) => console.warn("Rattachement TMDB après import :", err));
  }
  const code = genererCode(id); // code de récupération, montré une seule fois
  await startSession(id);
  return NextResponse.json({ ok: true, code });
}
