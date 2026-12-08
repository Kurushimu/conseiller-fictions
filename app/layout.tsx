import type { Metadata, Viewport } from "next";
import Link from "next/link";
import Attribution from "@/components/Attribution";
import "./globals.css";

export const metadata: Metadata = {
  title: "Flair",
  description: "Flair, l'appli qui a du flair pour tes goûts : films, séries, animés et lectures",
  appleWebApp: { title: "Flair", capable: true, statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#14121a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <main>
          {children}
          <Attribution />
        </main>
        <nav className="tabbar">
          <Link href="/">✨ Envie</Link>
          <Link href="/discuter">💬 Discuter</Link>
          <Link href="/journal">📒 Journal</Link>
          <Link href="/profil">👤 Profil</Link>
        </nav>
      </body>
    </html>
  );
}
