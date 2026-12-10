"use client";

// Choix « Seulement sur mes plateformes », gardé sur l'appareil (activé par défaut).
const CLE = "flair_filtre_plateformes";

export function lireFiltre(): boolean {
  try {
    return localStorage.getItem(CLE) !== "0";
  } catch {
    return true;
  }
}

export function ecrireFiltre(actif: boolean) {
  try {
    localStorage.setItem(CLE, actif ? "1" : "0");
  } catch {
    // stockage indisponible (navigation privée) : tant pis, le choix vaut pour cette visite
  }
}
