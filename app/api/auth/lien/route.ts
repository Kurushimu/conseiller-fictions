import { NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { infoLien, ipDe, motDePasseValide, utiliserLien } from "@/lib/recup";

export const runtime = "nodejs";

/** Vérifie un lien de réinitialisation (pour afficher le pseudo concerné). */
export async function GET(req: Request) {
  const jeton = new URL(req.url).searchParams.get("jeton") ?? "";
  const info = infoLien(jeton);
  if (!info) return NextResponse.json({ error: "Ce lien n'est plus valable (déjà utilisé ou expiré). Demande-en un nouveau." }, { status: 410 });
  return NextResponse.json(info);
}

/** Utilise le lien : nouveau mot de passe, connexion, nouveau code de récupération. */
export async function POST(req: Request) {
  const { jeton, password } = (await req.json()) as { jeton?: unknown; password?: unknown };
  if (!motDePasseValide(password)) return NextResponse.json({ error: "Mot de passe de 8 caractères minimum." }, { status: 400 });
  const r = utiliserLien(typeof jeton === "string" ? jeton : "", password, ipDe(req));
  if (!r.ok) return NextResponse.json({ error: r.erreur }, { status: r.statut });
  await startSession(r.userId);
  return NextResponse.json({ ok: true, code: r.code, username: r.username });
}
