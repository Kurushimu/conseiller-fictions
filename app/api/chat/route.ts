import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { discuter, type MessageChat } from "@/lib/chat";
import { getProfile, listJournal, logReco, recentRecoTitles, recosToday } from "@/lib/db";
import { ConseillerError, recommend } from "@/lib/recommend";
import { refusActifs } from "@/lib/refus";
import { modelePour, quotaPremium } from "@/lib/quota";
import { linkJournalAtMost } from "@/lib/tmdbLink";

export const runtime = "nodejs";
export const maxDuration = 120;

const LIMITE = Number(process.env.DAILY_LIMIT || 15);

/** Un message de la discussion : Haiku répond et propose des changements ; une demande de reco part chez Sonnet. */
export async function POST(req: Request) {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "Clé ANTHROPIC_API_KEY manquante (voir le README)." }, { status: 500 });
  }
  const b = (await req.json().catch(() => ({}))) as { messages?: unknown; plateformes_seules?: unknown };
  const messages = (Array.isArray(b.messages) ? b.messages : [])
    .filter((m): m is MessageChat => !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && !!m.content.trim())
    .slice(-20);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Message vide." }, { status: 400 });
  }
  // L'API attend une conversation qui commence par l'utilisateur.
  while (messages[0]?.role === "assistant") messages.shift();
  try {
    await linkJournalAtMost(user.id, 3000);
    const r = await discuter(user.id, messages);
    let reco = null;
    let note: string | null = null;
    if (r.recommandation) {
      if (recosToday(user.id) >= LIMITE) {
        note = `Tu as atteint la limite de ${LIMITE} recos pour aujourd'hui. Reviens demain !`;
      } else {
        const { model, premium } = modelePour(user);
        const res = await recommend(getProfile(user.id), listJournal(user.id), r.recommandation, recentRecoTitles(user.id), model, {
          refus: refusActifs(user.id),
          plateformesSeules: b.plateformes_seules === true,
        });
        logReco(user.id, r.recommandation, res, premium);
        reco = { ...res, mode: premium ? ("premium" as const) : ("eco" as const), quota: quotaPremium(user) };
      }
    }
    return NextResponse.json({ ...r, reco, note });
  } catch (err) {
    console.error(err);
    let message = "Erreur inattendue, réessaie.";
    if (err instanceof ConseillerError) message = err.message;
    else if (err instanceof Anthropic.AuthenticationError) message = "Clé API Anthropic refusée : vérifie la configuration.";
    else if (err instanceof Anthropic.RateLimitError) message = "Trop de demandes en même temps, réessaie dans une minute.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}