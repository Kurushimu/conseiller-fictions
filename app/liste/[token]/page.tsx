import type { Metadata } from "next";
import { listeEnviesPublique } from "@/lib/partage";
import type { Categorie } from "@/lib/types";

// Page publique (sans compte) : la liste d'envies que quelqu'un a choisi de partager.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Liste d'envies · Flair", robots: { index: false, follow: false } };

const SECTIONS: { cat: Categorie; titre: string }[] = [
  { cat: "livre", titre: "📚 Livres, BD, mangas" },
  { cat: "film", titre: "🎬 Films" },
  { cat: "serie", titre: "📺 Séries" },
];

export default async function ListePartagee({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const liste = listeEnviesPublique(token);
  return (
    <>
      {/* Visiteur sans compte : pas de barre d'onglets de l'appli. */}
      <style>{`.tabbar { display: none; }`}</style>
      {!liste ? (
        <>
          <h1>Lien expiré</h1>
          <p className="sub">Cette liste d&apos;envies n&apos;existe pas ou n&apos;est plus partagée.</p>
        </>
      ) : (
        <>
          <h1>🎁 La liste d&apos;envies de {liste.pseudo}</h1>
          <p className="sub">Des idées de cadeaux choisies par {liste.pseudo} sur Flair.</p>
          {liste.envies.length === 0 && <p className="muted">La liste est vide pour l&apos;instant.</p>}
          {SECTIONS.map((s) => {
            const rows = liste.envies.filter((e) => e.categorie === s.cat);
            if (!rows.length) return null;
            return (
              <div key={s.cat} className="card">
                <h2>{s.titre}</h2>
                {rows.map((e) => (
                  <div key={e.titre} style={{ borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 8 }}>
                    <strong>{e.titre}</strong>
                    {e.type && <span className="muted"> · {e.type}</span>}
                    {e.possede && (
                      <div className="muted">
                        A déjà : {[e.possede_detail, e.support].filter(Boolean).join(", ") || "une partie"} (évite les doublons)
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
          <p className="attrib">Pense à te coordonner avec les autres pour ne pas offrir deux fois la même chose.</p>
        </>
      )}
    </>
  );
}
