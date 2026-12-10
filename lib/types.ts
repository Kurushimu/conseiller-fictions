export type Categorie = "film" | "serie" | "livre";

export const STATUTS = ["Vu", "Lu", "En cours", "À reprendre", "À voir / lire", "Abandonné"] as const;
export type Statut = (typeof STATUTS)[number];

export const MOTIFS_ARRET = { decroche: "Décroché sans raison (j'aimais bien)", pas_aime: "Pas aimé" } as const;
export type MotifArret = keyof typeof MOTIFS_ARRET;
/** Statuts « vu en partie », où la progression et le motif d'arrêt ont un sens. */
export const STATUTS_PARTIELS: Statut[] = ["En cours", "À reprendre", "Abandonné"];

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
  /** Pourquoi il s'est arrêté (En cours / À reprendre / Abandonné) : « decroche » = sans rejet, « pas_aime » = rejet. */
  motif_arret?: MotifArret | null;
  note: number | null;
  plu: string | null;
  deplu: string | null;
  possede: boolean;
  support: string | null;
  possede_detail: string | null;
  tmdb_id: number | null;
  tmdb_media: "movie" | "tv" | null;
  /** Saga TMDB (collection) du film, pour écarter les autres films de la même saga. Géré par le serveur. */
  tmdb_collection?: number | null;
  /** Vrai quand le serveur a déjà cherché l'œuvre sur TMDB (trouvée ou non). Géré par le serveur. */
  tmdb_checked?: boolean;
  /** Dans sa liste d'envies partageable (idées cadeaux). */
  cadeau?: boolean;
}

export type JournalInput = Omit<JournalEntry, "id" | "tmdb_collection" | "tmdb_checked">;

/** Profil de goûts guidé (écran « Configurer mon profil de goûts »). */
export interface Prefs {
  /** Ce qui l'intéresse : films, séries, livres (plusieurs possibles). Vide = tout. Filtre l'affinage et les recos. */
  categories: Categorie[];
  /** Sous-catégories cochées, « famille:type » (ex. « film:Animation ») ; aucune pour une famille = tous ses types. */
  types: string[];
  aimes: string[]; // sous-genres aimés
  evites: string[]; // sous-genres à éviter
  /** Sous-genres qu'il a retirés lui-même : la synthèse du tri ne les remet plus. */
  retires: string[];
  references: string; // œuvres de référence, personnages marquants
  rythme: string; // binge, demi-binge, hebdo, indifférent
  refus: string; // ce qu'il refuse (ex. : pas d'animé japonais en série)
  letterboxd: string; // pseudo Letterboxd, pour synchroniser le flux public
}

export const PREFS_VIDES: Prefs = { categories: [], types: [], aimes: [], evites: [], retires: [], references: "", rythme: "indifférent", refus: "", letterboxd: "" };

export interface Profile {
  texte: string;
  plateformes: string[];
  langue: string;
  prefs: Prefs;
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
  /** Lectures : auteur(s), nombre de pages et fiche Open Library quand on la trouve. */
  auteurs?: string[];
  pages?: number | null;
  fiche?: string | null;
}

export interface RecommendResult {
  recommandations: Recommendation[];
  mot_du_conseiller: string;
  question: string | null;
  /** Une œuvre de sa liste « À voir / lire » qui colle à l'envie, rappelée à part (titre du journal). */
  rappel_liste: string | null;
  exclus: string[]; // titres écartés par les garde-fous (pour transparence)
  /** Vrai si le filtre « seulement sur mes plateformes » était actif pour cette demande. */
  filtre_plateformes?: boolean;
  /** « premium » (Sonnet, dans le quota) ou « eco » (Haiku, quota épuisé), et ce qu'il reste du quota. Ajouté par la route. */
  mode?: "premium" | "eco";
  quota?: { quota: number; restantes: number; illimite: boolean; periode: "month" | "day" | "total" };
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

/** Raisons de refus d'une reco (« Pas pour moi »). « Déjà vu » passe par le retour « Je l'ai vu ». */
export const RAISONS_REFUS = {
  pas_mood: "Pas le mood",
  trop_lent: "Trop lent / trop long",
  pas_genre: "Pas mon genre",
  pas_dispo: "Pas dispo pour moi",
  autre: "Autre raison",
} as const;
export type RaisonRefus = keyof typeof RAISONS_REFUS;

export interface Refus {
  titre: string;
  categorie: Categorie;
  sous_genres: string[];
  raison: RaisonRefus;
  phrase: string | null;
  cle: string;
  created_at: string;
}
