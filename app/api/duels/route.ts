import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { CHOIX, etatDuels, OBJECTIF, remplirFile, repondre, synthese, type Choix } from "@/lib/duels";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Prépare le prochain duel (en attend un s'il n'y en a aucun) et en génère d'avance en arrière-plan. */
async function etatAvecSuite(userId: number) {
  if (!etatDuels(userId).prochain) await remplirFile(userId, 1);
  remplirFile(userId, 3).catch((e) => console.error("Duels (arrière-plan) :", e));
  return etatDuels(userId);
}

function sansCle() {
  return process.env.ANTHROPIC_API_KEY
    ? null
    : NextResponse.json({ error: "Clé ANTHROPIC_API_KEY manquante (voir le README)." }, { status: 500 });
}

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const manque = sansCle();
  if (manque) return manque;
  try {
    return NextResponse.json(await etatAvecSuite(user.id));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Impossible de préparer un duel, réessaie." }, { status: 502 });
  }
}

export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const manque = sansCle();
  if (manque) return manque;
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; choix?: unknown; vu_a?: unknown; vu_b?: unknown };
  if (typeof body.id !== "number" || !CHOIX.includes(body.choix as Choix)) {
    return NextResponse.json({ error: "Réponse invalide." }, { status: 400 });
  }
  const avant = etatDuels(user.id).repondus;
  repondre(user.id, body.id, body.choix as Choix, body.vu_a === true, body.vu_b === true);
  try {
    // Pile à l'objectif : le profil est mis à jour automatiquement.
    let resume: string | null = null;
    if (avant < OBJECTIF && etatDuels(user.id).repondus >= OBJECTIF) resume = (await synthese(user.id)).resume;
    return NextResponse.json({ ...(await etatAvecSuite(user.id)), resume });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Réponse enregistrée, mais le duel suivant n'a pas pu être préparé. Réessaie." }, { status: 502 });
  }
}