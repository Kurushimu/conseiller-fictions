"use client";

// Choix des formats : familles (films, séries, lectures) puis sous-catégories (live action, animation, manga…).
import { PLATEFORMES } from "@/lib/platforms";
import { CATEGORIES, categoriesActives, cle } from "@/lib/prefs";
import { TYPES, type Categorie, type Prefs } from "@/lib/types";

const bascule = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

export function Formats({ prefs, onChange }: { prefs: Prefs; onChange: (patch: Partial<Prefs>) => void }) {
  const cats = categoriesActives(prefs);
  // On garde toujours au moins une famille ; toutes cochées = aucune restriction.
  const basculeCat = (c: Categorie) => {
    const suite = cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c];
    if (!suite.length) return;
    onChange({ categories: suite.length === CATEGORIES.length ? [] : suite, types: prefs.types.filter((k) => suite.includes(k.split(":")[0] as Categorie)) });
  };
  return (
    <>
      <div className="chips">
        {CATEGORIES.map((c) => (
          <button key={c.cat} className={`chip ${cats.includes(c.cat) ? "on" : ""}`} onClick={() => basculeCat(c.cat)} aria-pressed={cats.includes(c.cat)}>
            {cats.includes(c.cat) ? "✓ " : ""}
            {c.emoji} {c.label}
          </button>
        ))}
      </div>
      {cats.map((c) => {
        const choisis = TYPES[c].filter((t) => prefs.types.includes(cle(c, t)));
        return (
          <div key={c}>
            <label>
              {CATEGORIES.find((x) => x.cat === c)?.label.split(",")[0]} : lesquels ?{" "}
              <span className="muted">{choisis.length === 0 || choisis.length === TYPES[c].length ? "(tous)" : ""}</span>
            </label>
            <div className="chips" style={{ marginTop: 4 }}>
              {TYPES[c].map((t) => (
                <button key={t} className={`chip ${choisis.includes(t) ? "on" : ""}`} onClick={() => onChange({ types: bascule(prefs.types, cle(c, t)) })} aria-pressed={choisis.includes(t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

export function Plateformes({ choisies, onChange }: { choisies: string[]; onChange: (p: string[]) => void }) {
  return (
    <div className="chips">
      {PLATEFORMES.map((x) => (
        <button key={x.nom} className={`chip ${choisies.includes(x.nom) ? "on" : ""}`} onClick={() => onChange(bascule(choisies, x.nom))}>
          {x.nom}
        </button>
      ))}
    </div>
  );
}
