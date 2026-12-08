"use client";
// Voix gratuite, entièrement dans le navigateur : dictée (Web Speech API) et lecture à voix haute
// (speechSynthesis). Rien n'est envoyé à Flair à part le texte reconnu, comme si on l'avait tapé.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Reco = { stop(): void; start(): void; abort(): void };

export function dicteeDisponible(): boolean {
  if (typeof window === "undefined") return false;
  return !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

export function lectureDisponible(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Lance une dictée en français. `onTexte` reçoit le texte au fil de l'eau (provisoire puis final),
 * `onFin` le texte final (vide si rien compris), `onErreur` un message lisible.
 */
export function dicter(opts: { onTexte: (t: string) => void; onFin: (t: string) => void; onErreur: (m: string) => void }): Reco | null {
  const C = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!C) return null;
  const r = new C();
  r.lang = "fr-FR";
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  let texte = "";
  r.onresult = (e: any) => {
    texte = Array.from(e.results as ArrayLike<any>)
      .map((x: any) => x[0]?.transcript ?? "")
      .join("")
      .trim();
    opts.onTexte(texte);
  };
  r.onerror = (e: any) => {
    const m: Record<string, string> = {
      "not-allowed": "Micro refusé. Autorise le micro pour ce site dans les réglages du navigateur.",
      "service-not-allowed": "La dictée n'est pas disponible ici. Utilise le micro de ton clavier.",
      "no-speech": "Je n'ai rien entendu. Réessaie en parlant juste après avoir touché le micro.",
      "audio-capture": "Aucun micro trouvé.",
      network: "La dictée a besoin d'internet.",
    };
    if (e.error !== "aborted") opts.onErreur(m[e.error] ?? "La dictée a échoué. Réessaie.");
  };
  r.onend = () => opts.onFin(texte);
  try {
    r.start();
  } catch {
    opts.onErreur("La dictée n'a pas pu démarrer. Réessaie.");
    return null;
  }
  return r;
}

/** Retire ce qui se lit mal : emojis, markdown, liens. */
function nettoyer(t: string): string {
  return t
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`>|]/g, "")
    .replace(/\p{Extended_Pictographic}|️/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

let voixFr: SpeechSynthesisVoice | null | undefined;
function choisirVoix(): SpeechSynthesisVoice | null {
  if (voixFr !== undefined && voixFr !== null) return voixFr;
  const v = window.speechSynthesis.getVoices().filter((x) => x.lang?.toLowerCase().startsWith("fr"));
  voixFr = v.find((x) => /fr-be/i.test(x.lang)) ?? v.find((x) => /fr-fr/i.test(x.lang)) ?? v[0] ?? null;
  return voixFr;
}

export function parler(texte: string, onFin?: () => void): void {
  if (!lectureDisponible()) return;
  const s = window.speechSynthesis;
  s.cancel();
  const u = new SpeechSynthesisUtterance(nettoyer(texte));
  u.lang = "fr-FR";
  const v = choisirVoix();
  if (v) u.voice = v;
  u.rate = 1.05;
  u.onend = () => onFin?.();
  u.onerror = () => onFin?.();
  s.speak(u);
}

export function taire(): void {
  if (lectureDisponible()) window.speechSynthesis.cancel();
}

/** iOS n'autorise la lecture qu'après un geste : on « débloque » la voix au moment du toucher. */
export function debloquer(): void {
  if (!lectureDisponible()) return;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  window.speechSynthesis.speak(u);
}
