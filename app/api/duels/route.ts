import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { CHOIX_DUEL, corrigerDerniere, etat, MODES, PALIER, prochain, remplir, type Mode, repondreDuel, repondreTri, REPONSES_TRI, synthese, type ChoixDuel, type ReponseTri } from "@/lib/duels";
import { clesValides, reponseDesEtoiles } from "@/lib/prefs";
import { linkJournalAtMost } from "@/lib/tmdbLink";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Renvoie la prochaine question (en attend une si la file est vide) et prépare la suite en arrière-plan. */
async function suite(userId: number, mode: Mode, focus: string[]) {
  if (!prochain(userId, mode, focus)) await remplir(userId, mode, focus);
  remplir(userId, mode, focus).catch((e) => console.error("Affiner (arrière-plan) :", e));
  return { ...etat(userId, focus), prochain: prochain(userId, mode, focus) };
}
/** Filtre temporaire de la session : « film:Animation,serie:Live action » (GET) ou liste (POST). */
const focusDe = (v: unknown): string[] => clesValides(typeof v === "string" ? v.split(",") : v);
const modeDe = (v: unknown): Mode => (MODES.includes(v as Mode) ? (v as Mode) : "melange");

const sansCle = () =>
  process.env.ANTHROPIC_API_KEY ? null : NextResponse.json({ error: "Clé ANTHROPIC_API_KEY manquante (voir le README)." }, { status: 500 });

export async function GET(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const manque = sansCle();
  if (manque) return manque;
  try {
    const q = new URL(req.url).searchParams;
    return NextResponse.json(await suite(user.id, modeDe(q.get("mode")), focusDe(q.get("focus") ?? "")));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Impossible de préparer la suite, réessaie." }, { status: 502 });
  }
}

/** Étoiles 1 à 5 (note facultative en un tap), sinon null. */
const etoilesDe = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);

/** { type: "tri", id, reponse } | { type: "tri", id, etoiles } | { type: "duel", id, choix } | { type: "corriger" } | { type: "synthese" } */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const manque = sansCle();
  if (manque) return manque;
  const b = (await req.json().catch(() => ({}))) as { type?: unknown; id?: unknown; reponse?: unknown; etoiles?: unknown; choix?: unknown; mode?: unknown; focus?: unknown };
  const mode = modeDe(b.mode);
  const focus = focusDe(b.focus);
  try {
    if (b.type === "corriger") {
      // Annule la dernière réponse et la repose tout de suite.
      const repose = corrigerDerniere(user.id);
      if (!repose) return NextResponse.json({ error: "Rien à corriger (seulement les réponses des dernières 24 h)." }, { status: 400 });
      remplir(user.id, mode, focus).catch((e) => console.error("Affiner (arrière-plan) :", e));
      return NextResponse.json({ ...etat(user.id, focus), prochain: repose });
    }
    if (b.type === "synthese") {
      if (etat(user.id).repondus < 10) return NextResponse.json({ error: "Réponds à au moins 10 questions d'abord." }, { status: 400 });
      return NextResponse.json({ ...(await suite(user.id, mode, focus)), resume: (await synthese(user.id)).resume });
    }
    const avant = etat(user.id).repondus;
    const etoiles = etoilesDe(b.etoiles);
    // Une note en étoiles suffit : elle dit aussi s'il a aimé.
    const reponse = etoiles !== null ? reponseDesEtoiles(etoiles) : (b.reponse as ReponseTri);
    if (b.type === "tri" && typeof b.id === "number" && REPONSES_TRI.includes(reponse)) {
      repondreTri(user.id, b.id, reponse, etoiles);
      await linkJournalAtMost(user.id, 3000);
    } else if (b.type === "duel" && typeof b.id === "number" && CHOIX_DUEL.includes(b.choix as ChoixDuel)) {
      repondreDuel(user.id, b.id, b.choix as ChoixDuel);
    } else {
      return NextResponse.json({ error: "Réponse invalide." }, { status: 400 });
    }
    // Chaque palier de 25 réponses franchi : le profil est mis à jour automatiquement.
    const palierFranchi = Math.floor(etat(user.id).repondus / PALIER) > Math.floor(avant / PALIER);
    const resume = palierFranchi ? (await synthese(user.id)).resume : null;
    return NextResponse.json({ ...(await suite(user.id, mode, focus)), resume });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Réponse enregistrée, mais la suite n'a pas pu être préparée. Réessaie." }, { status: 502 });
  }
}