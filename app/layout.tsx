import type { Metadata, Viewport } from "next";
import Link from "next/link";
import Attribution from "@/components/Attribution";
import "./globals.css";

export const metadata: Metadata = {
  title: "Conseiller fictions",
  description: "Ton conseiller perso en films, séries et lectures",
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
