import type { MetadataRoute } from "next";

/** Pour « Ajouter à l'écran d'accueil » sur téléphone. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Flair",
    short_name: "Flair",
    description: "L'appli qui a du flair pour tes goûts : films, séries, animés et lectures",
    start_url: "/",
    display: "standalone",
    background_color: "#14121a",
    theme_color: "#14121a",
    lang: "fr",
  };
}