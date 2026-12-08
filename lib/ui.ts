export const STATUT_CLASS: Record<string, string> = {
  Vu: "ok",
  Lu: "ok",
  "En cours": "cours",
  "À reprendre": "repr",
  "À voir / lire": "liste",
  Abandonné: "ab",
};

export const SLOT_LABEL = { sure: "Le choix sûr", a_cote: "Un peu à côté", pari: "Le pari" } as const;
