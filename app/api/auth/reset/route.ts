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
  return NextResponse.json({ etat: e.actif ? e.resultat : "inactif", message: MESSAGES[e.actif ? e.resultat : "inactif"] });
}
