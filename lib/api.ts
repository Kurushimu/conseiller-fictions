import { NextResponse } from "next/server";
import { currentUser } from "./auth";

/** Renvoie l'utilisateur connecté, ou une réponse 401 à renvoyer telle quelle. */
export async function requireUser() {
  const user = await currentUser();
  if (!user) return { user: null, denied: NextResponse.json({ error: "Connecte-toi d'abord." }, { status: 401 }) } as const;
  return { user, denied: null } as const;
}
