import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { getProfile, listJournal, logReco, recentRecoTitles, recosToday } from "@/lib/db";
import { ConseillerError, recommend } from "@/lib/recommend";
import { syncLetterboxd } from "@/lib/letterboxd";
import { modelePour, quotaPremium } from "@/lib/quota";
import { refusActifs } from "@/lib/refus";
import { linkJournalAtMost } from "@/lib/tmdbLink";

export const runtime = "nodejs";
export const maxDuration = 120;

// Garde-fou budget : nombre de demandes par personne et par jour.
const LIMITE = Number(process.env.DAILY_LIMIT || 15);

export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { envie, plateformes_seules } = (await req.json()) as { envie?: string; plateformes_seules?: boolean };
  if (!envie?.trim()) return NextResponse.json({ error: "Décris ton envie du moment." }, { status: 400 });
  if (envie.length > 2000) return NextResponse.json({ error: "Ton envie est trop longue (2000 caractères max)." }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "Clé ANTHROPIC_API_KEY manquante (voir le README)." }, { status: 500 });
  }
  if (recosToday(user.id) >= LIMITE) {
    return NextResponse.json({ error: `Tu as atteint la limite de ${LIMITE} demandes pour aujourd'hui. Reviens demain !` }, { status: 429 });
  }
  try {
    // Rattache à TMDB ce qui ne l'est pas encore (rapide : chaque entrée n'est cherchée qu'une fois).
    // Récupère les derniers films notés sur Letterboxd (au plus toutes les 6 h ; un échec ne bloque pas la reco).
    const pseudo = getProfile(user.id).prefs.letterboxd;
    if (pseudo) await syncLetterboxd(user.id, pseudo).catch((e) => console.error("Synchro Letterboxd :", e));
    await linkJournalAtMost(user.id, 8000);
    // Recos premium (Sonnet) dans le quota, puis mode éco (Haiku).
    const { model, premium } = modelePour(user);
    const result = await recommend(getProfile(user.id), listJournal(user.id), envie.trim(), recentRecoTitles(user.id), model, {
      refus: refusActifs(user.id),
      plateformesSeules: plateformes_seules === true,
    });
    logReco(user.id, envie.trim(), result, premium);
    return NextResponse.json({ ...result, mode: premium ? "premium" : "eco", quota: quotaPremium(user) });
  } catch (err) {
    console.error(err);
    let message = "Erreur inattendue, réessaie.";
    if (err instanceof ConseillerError) message = err.message;
    else if (err instanceof Anthropic.AuthenticationError) message = "Clé API Anthropic refusée : vérifie la configuration.";
    else if (err instanceof Anthropic.RateLimitError) message = "Trop de demandes d'un coup, réessaie dans une minute.";
    else if (err instanceof Anthropic.APIError) message = `Erreur de l'API Claude (${err.status}).`;
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
