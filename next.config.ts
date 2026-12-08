import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  // Fixe la racine sur ce dossier : sous Windows, un package-lock.json qui traîne dans
  // C:\Users\<toi> faisait croire à Next.js que le projet commençait là (avertissement au démarrage).
  turbopack: { root: process.cwd() },
  // Pas de fichier AGENTS.md généré dans le projet à chaque `npm run dev`.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
