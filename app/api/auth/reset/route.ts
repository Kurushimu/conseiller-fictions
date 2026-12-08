import { NextResponse } from "next/server";
import { appliquerReset } from "@/lib/reset";

export const runtime = "nodejs";

const MESSAGES = {
  inactif: "Aucune réinitialisation en cours : RESET_USER ou RESET_PASSWORD est absent (ou le redéploiement n'est pas encore fait).",
  applique: "Mot de passe réinitialisé. Connecte-toi avec le nouveau, puis retire RESET_USER et RESET_PASSWORD de Railway.",
  deja_applique: "Déjà appliqué : connecte-toi avec le mot de passe de RESET_PASSWORD, puis retire les deux variables de Railway.",
  compte_introuvable: "Aucun compte ne porte le pseudo indiqué dans RESET_USER. Vérifie l'orthographe.",
  trop_court: "RESET_PASSWORD est trop court : 8 caractères minimum.",
} as const;

/** Vérification depuis le téléphone : applique la réinitialisation Railway et dit où on en est. */
export async function GET() {
  const e = appliquerReset();
  const reponse: Record<string, unknown> = { etat: e.actif ? e.resultat : "inactif", message: MESSAGES[e.actif ? e.resultat : "inactif"] };
  if (!e.actif) {
    // Aide au diagnostic : quelles variables le serveur voit vraiment (noms seulement, jamais les valeurs).
    reponse.RESET_USER = process.env.RESET_USER?.trim() ? "présente" : "absente";
    reponse.RESET_PASSWORD = process.env.RESET_PASSWORD?.trim() ? "présente" : "absente";
    const proches = Object.keys(process.env).filter((k) => /reset|passw|user/i.test(k) && !["RESET_USER", "RESET_PASSWORD"].includes(k) && !/^(npm_|USERPROFILE|USERNAME|USERDOMAIN)/i.test(k));
    if (proches.length) reponse.variables_au_nom_proche = proches;
    reponse.aide = "Si tu viens de les ajouter dans Railway, appuie sur « Deploy » (bandeau en haut) : sinon elles ne sont pas encore actives. Les noms doivent être exactement RESET_USER et RESET_PASSWORD, dans le service conseiller-fictions.";
  }
  return NextResponse.json(reponse);
}
