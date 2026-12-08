import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { creerLien, estAdminReset } from "@/lib/recup";

export const runtime = "nodejs";

/** Admin uniquement (ADMIN_RESETTERS) : crée un lien de réinitialisation pour un compte. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  if (!estAdminReset(user.username)) return NextResponse.json({ error: "Réservé aux administrateurs." }, { status: 403 });
  const { username } = (await req.json()) as { username?: unknown };
  const lien = typeof username === "string" && username.trim() ? creerLien(user.username, username.trim()) : null;
  if (!lien) return NextResponse.json({ error: "Aucun compte avec ce pseudo." }, { status: 404 });
  console.log(`[recup] Lien de réinitialisation créé par « ${user.username} » pour « ${lien.username} ».`);
  const hote = req.headers.get("x-forwarded-host");
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() || "https";
  const origine = hote ? `${proto}://${hote}` : new URL(req.url).origin;
  return NextResponse.json({ url: `${origine}/reinitialiser#${lien.jeton}`, username: lien.username, expire: lien.expire });
}
