export type Categorie = "film" | "serie" | "livre";

export const STATUTS = ["Vu", "Lu", "En cours", "À reprendre", "À voir / lire", "Abandonné"] as const;
export type Statut = (typeof STATUTS)[number];

export const TYPES: Record<Categorie, string[]> = {
  film: ["Live action", "Animation"],
  serie: ["Live action", "Animation japonaise", "Animation américaine", "Dessin animé / autre animation"],
  livre: ["Roman", "Comics", "Manga", "Manhwa", "BD franco-belge"],
};

export interface JournalEntry {
  id: number;
  categorie: Categorie;
  titre: string;
  type: string | null;
  statut: Statut;
  progression: string | null;
  note: number | null;
  plu: string | null;
  deplu: string | null;
  possede: boolean;
  support: string | null;
  possede_detail: string | null;
  tmdb_id: number | null;
  tmdb_media: "movie" | "tv" | null;
}

export type JournalInput = Omit<JournalEntry, "id">;

export interface Profile {
  texte: string;
  plateformes: string[];
  langue: string;
}

export interface Provider {
  nom: string;
  logo: string | null;
}

export interface Disponibilite {
  lien: string | null; // page TMDB/JustWatch pour le pays
  abonnement: Provider[];
  location: Provider[];
  achat: Provider[];
}

export interface Recommendation {
  slot: "sure" | "a_cote" | "pari";
  titre_vf: string;
  titre_vo: string;
  annee: number | null;
  format: string;
  duree: string;
  sous_genres: string[];
  pourquoi: string;
  avertissement: string | null;
  ou_le_trouver: string;
  poster: string | null;
  tmdb_id: number | null;
  tmdb_media: "movie" | "tv" | null;
  dispo: Disponibilite | null;
}

export interface RecommendResult {
  recommandations: Recommendation[];
  mot_du_conseiller: string;
  question: string | null;
  exclus: string[]; // titres écartés par les garde-fous (pour transparence)
  usage: {
    input: number;
    cache_read: number;
    cache_write: number;
    output: number;
    /** Modèle(s) qui ont réellement répondu, tels que renvoyés par l'API. */
    modeles: string[];
    /** Vrai si l'API a basculé sur un modèle de secours pour au moins un appel. */
    fallback: boolean;
    /** Coût estimé en dollars (tarifs publics), null si le modèle n'a pas de tarif connu. */
    cout_usd: number | null;
  };
}
