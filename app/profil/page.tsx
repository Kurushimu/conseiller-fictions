"use client";

import { useEffect, useState } from "react";
import Letterboxd from "@/components/Letterboxd";
import SecuriteCompte from "@/components/SecuriteCompte";
import { api } from "@/lib/client";
import { PLATEFORMES } from "@/lib/platforms";
import { CATEGORIES, categoriesActives, FORMATS_PAR_CAT, RYTHMES, SOUS_GENRES } from "@/lib/prefs";
import type { Categorie, Prefs, Profile } from "@/lib/types";

type P = Profile & { username: string };

export default function Profil() {
  const [p, setP] = useState<P | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<P>("/api/profile").then(setP, () => {});
  }, []);

  if (!p) return <p className="muted">Chargement…</p>;

  const setPrefs = (patch: Partial<Prefs>) => setP({ ...p, prefs: { ...p.prefs, ...patch } });
  const bascule = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

  // Un sous-genre passe par trois états : neutre → aimé → à éviter → neutre.
  const cycleGenre = (g: string) => {
    const { aimes, evites } = p.prefs;
    if (aimes.includes(g)) setPrefs({ aimes: aimes.filter((x) => x !== g), evites: [...evites, g] });
    else if (evites.includes(g)) setPrefs({ evites: evites.filter((x) => x !== g) });
    else setPrefs({ aimes: [...aimes, g] });
  };
  // Familles cochées (rien = tout) ; on en garde toujours au moins une.
  const cats = categoriesActives(p.prefs);
  const basculeCat = (c: Categorie) => {
    const suite = cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c];
    if (!suite.length) return;
    const permis = suite.flatMap((x) => FORMATS_PAR_CAT[x]);
    setPrefs({ categories: suite.length === CATEGORIES.length ? [] : suite, formats: p.prefs.formats.filter((f) => permis.includes(f)) });
  };
  const etatGenre = (g: string) => (p.prefs.aimes.includes(g) ? "on" : p.prefs.evites.includes(g) ? "off" : "");

  async function save() {
    await api("/api/profile", { method: "PUT", body: JSON.stringify(p) });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <>
      <h1>Configurer mon profil de goûts</h1>
      <p className="sub">
        Connecté en tant que {p.username}. Le conseiller s&apos;en sert à chaque demande ; tu peux le modifier quand tu veux.
      </p>

      <div className="card">
        <h2>1. Ce qui t&apos;intéresse</h2>
        <p className="muted">Coche une ou plusieurs familles : le tri d&apos;affiches et les recos ne te proposeront que celles-là.</p>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c.cat} className={`chip ${cats.includes(c.cat) ? "on" : ""}`} onClick={() => basculeCat(c.cat)} aria-pressed={cats.includes(c.cat)}>
              {cats.includes(c.cat) ? "✓ " : ""}
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>2. Les sous-genres</h2>
        <p className="muted">Touche une fois pour « j&apos;aime » (jaune), deux fois pour « à éviter » (rouge), trois fois pour revenir à neutre.</p>
        {SOUS_GENRES.map((s) => (
          <div key={s.groupe}>
            <label>{s.groupe}</label>
            <div className="chips">
              {s.items.map((g) => (
                <button key={g} className={`chip ${etatGenre(g)}`} onClick={() => cycleGenre(g)}>
                  {etatGenre(g) === "off" ? "✕ " : ""}
                  {g}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>3. Tes œuvres de référence</h2>
        <p className="muted">
          {[...CATEGORIES.filter((c) => cats.includes(c.cat)).map((c) => c.label.split(",")[0].toLowerCase()), "personnages"].join(", ").replace(/^./, (x) => x.toUpperCase())} qui
          t&apos;ont marqué, et pourquoi en quelques mots.
        </p>
        <textarea
          style={{ minHeight: 110 }}
          value={p.prefs.references}
          onChange={(e) => setPrefs({ references: e.target.value })}
          placeholder={`Ex. : ${cats.includes("livre") && !cats.includes("film") ? "La Roue du Temps, Berserk" : "Le Seigneur des Anneaux, Dune"} ; j'aime les personnages qui construisent quelque chose`}
        />
        <div className="actions">
          <a href="/duels" className="chip on">
            🎯 Affiner mes goûts : tri rapide d&apos;affiches + duels « Tu préfères… ? »
          </a>
        </div>
      </div>

      <div className="card">
        <h2>4. Les formats</h2>
        <label>Ce que tu regardes ou lis volontiers</label>
        <div className="chips">
          {cats.flatMap((c) => FORMATS_PAR_CAT[c]).map((f) => (
            <button key={f} className={`chip ${p.prefs.formats.includes(f) ? "on" : ""}`} onClick={() => setPrefs({ formats: bascule(p.prefs.formats, f) })}>
              {f}
            </button>
          ))}
        </div>
        {cats.includes("serie") && (
          <>
            <label>Ton rythme pour les séries</label>
            <select value={p.prefs.rythme} onChange={(e) => setPrefs({ rythme: e.target.value })}>
              {RYTHMES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="card">
        <h2>5. Ce que tu refuses</h2>
        <p className="muted">Ce que le conseiller ne doit jamais te proposer.</p>
        <textarea
          style={{ minHeight: 80 }}
          value={p.prefs.refus}
          onChange={(e) => setPrefs({ refus: e.target.value })}
          placeholder="Ex. : pas d'animé japonais en série, pas d'horreur, pas de séries annulées sans fin"
        />
      </div>

      {(cats.includes("film") || cats.includes("serie")) && (
        <div className="card">
          <h2>6. Où et comment tu regardes</h2>
          <label>Tes plateformes</label>
          <div className="chips">
            {PLATEFORMES.map((x) => (
              <button key={x.nom} className={`chip ${p.plateformes.includes(x.nom) ? "on" : ""}`} onClick={() => setP({ ...p, plateformes: bascule(p.plateformes, x.nom) })}>
                {x.nom}
              </button>
            ))}
          </div>
          <label>Langue</label>
          <select value={p.langue} onChange={(e) => setP({ ...p, langue: e.target.value })}>
            <option>indifférent</option>
            <option>VF</option>
            <option>VOSTFR</option>
          </select>
        </div>
      )}

      {cats.includes("film") && <Letterboxd pseudo={p.prefs.letterboxd ?? ""} onPseudo={(letterboxd) => setPrefs({ letterboxd })} />}

      <details className="card">
        <summary>{cats.includes("film") || cats.includes("serie") ? 7 : 6}. Notes libres (facultatif) : tout ce qui ne rentre pas dans les cases</summary>
        <textarea style={{ minHeight: 220, marginTop: 10 }} value={p.texte} onChange={(e) => setP({ ...p, texte: e.target.value })} />
      </details>

      <SecuriteCompte />

      <div className="actions">
        <button onClick={save}>{saved ? "Enregistré ✓" : "Enregistrer mon profil"}</button>
        <button className="ghost" onClick={logout}>
          Se déconnecter
        </button>
      </div>
    </>
  );
}
