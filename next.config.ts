import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 est un module natif : on le laisse hors du bundle.
  serverExternalPackages: ["better-sqlite3"],
  images: { unoptimized: true },
};

export default nextConfig;
