"use client";

import { useEffect, useState } from "react";
import { Formats, Plateformes } from "@/components/Formats";
import Letterboxd from "@/components/Letterboxd";
import SecuriteCompte from "@/components/SecuriteCompte";
import { api } from "@/lib/client";
import { categoriesActives, RYTHMES, SOUS_GENRES } from "@/lib/prefs";
import { MARQUEUR_REFS } from "@/lib/references";
import type { Prefs, Profile } from "@/lib/types";

type P = Profile & { username: string };

export default function Profil() {
  const [p, setP] = useState<P | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<P>("/api/profile").then(setP, () => {});
  }, []);

  if (!p) return <p className="muted">Chargement…</p>;

  const setPrefs = (patch: Partial<Prefs>) => setP({ ...p, prefs: { ...p.prefs, ...patch } });
  const cats = categoriesActives(p.prefs);
  const ecrans = cats.includes("film") || cats.includes("serie");

  // Un sous-genre passe par trois états : neutre → aimé → à éviter → neutre.
  // Ce qu'il retire lui-même n'est plus remis par la synthèse du jeu.
  const cycleGenre = (g: string) => {
    const { aimes, evites, retires } = p.prefs;
    if (aimes.includes(g)) setPrefs({ aimes: aimes.filter((x) => x !== g), evites: [...evites, g] });
    else if (evites.includes(g)) setPrefs({ evites: evites.filter((x) => x !== g), retires: [...new Set([...retires, g])] });
    else setPrefs({ aimes: [...aimes, g], retires: retires.filter((x) => x !== g) });
  };
  const retirer = (g: string) =>
    setPrefs({ aimes: p.prefs.aimes.filter((x) => x !== g), evites: p.prefs.evites.filter((x) => x !== g), retires: [...new Set([...p.prefs.retires, g])] });
  const etatGenre = (g: string) => (p.prefs.aimes.includes(g) ? "on" : p.prefs.evites.includes(g) ? "off" : "");
  // Références classées par le jeu (ligne marquée), et ce qu'il a écrit lui-même.
  const refsJeu = p.prefs.references
    .split("\n")
    .find((x) => x.startsWith(MARQUEUR_REFS))
    ?.slice(MARQUEUR_REFS.length)
    .trim();
  const rien = !p.prefs.aimes.length && !p.prefs.evites.length && !refsJeu;

  async function save() {
    await api("/api/profile", { method: "PUT", body: JSON.stringify(p) });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const enregistrer = (
    <button onClick={save} style={{ width: "100%" }}>
      {saved ? "Enregistré ✓" : "Enregistrer"}
    </button>
  );

  return (
    <>
      <h1>Mon profil</h1>
      <p className="sub">Connecté en tant que {p.username}. Tes goûts se construisent en jouant : rien n&apos;est obligatoire ici.</p>

      <a href="/duels" style={{ textDecoration: "none" }}>
        <div className="card" style={{ borderColor: "var(--accent)" }}>
          <strong>🎯 Jouer pour affiner mes goûts</strong>
          <div className="muted">Tri d&apos;affiches et duels « Tu préfères… ? ». Ton profil se met à jour tout seul.</div>
        </div>
      </a>

      <div className="card">
        <h2>Ce que j&apos;ai compris de toi</h2>
        {rien ? (
          <p className="muted">
            Rien encore : joue quelques minutes au <a href="/bienvenue">jeu des affiches</a> et je remplis ça pour toi.
          </p>
        ) : (
          <>
            {p.prefs.aimes.length > 0 && (
              <>
                <label>Tu aimes</label>
                <div className="chips" style={{ marginTop: 4 }}>
                  {p.prefs.aimes.map((g) => (
                    <button key={g} className="chip on" onClick={() => retirer(g)} title="Retirer">
                      {g} ✕
                    </button>
                  ))}
                </div>
              </>
            )}
            {p.prefs.evites.length > 0 && (
              <>
                <label>Moins ton truc</label>
                <div className="chips" style={{ marginTop: 4 }}>
                  {p.prefs.evites.map((g) => (
                    <button key={g} className="chip" style={{ borderColor: "var(--danger)", color: "var(--danger)" }} onClick={() => retirer(g)} title="Retirer">
                      {g} ✕
                    </button>
                  ))}
                </div>
              </>
            )}
            {refsJeu && (
              <>
                <label>Tes œuvres phares (classées par tes duels)</label>
                <p style={{ margin: "4px 0 0" }}>{refsJeu}</p>
              </>
            )}
            <p className="muted">Touche un sous-genre pour le retirer : je ne le remettrai plus.</p>
          </>
        )}
        <details>
          <summary>Corriger à la main (liste complète des sous-genres)</summary>
          <p className="muted">Une fois = j&apos;aime (jaune), deux fois = à éviter (rouge), trois fois = neutre.</p>
          {SOUS_GENRES.map((s) => (
            <div key={s.groupe}>
              <label>{s.groupe}</label>
              <div className="chips" style={{ marginTop: 4 }}>
                {s.items.map((g) => (
                  <button key={g} className={`chip ${etatGenre(g)}`} onClick={() => cycleGenre(g)}>
                    {etatGenre(g) === "off" ? "✕ " : ""}
                    {g}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </details>
      </div>

      <div className="card">
        <h2>Tes formats</h2>
        <p className="muted" style={{ marginTop: 4 }}>Le jeu et les recos ne te proposent que ça. Rien de précisé = tout.</p>
        <Formats prefs={p.prefs} onChange={setPrefs} />
        {ecrans && (
          <>
            <label>Tes plateformes</label>
            <Plateformes choisies={p.plateformes} onChange={(plateformes) => setP({ ...p, plateformes })} />
          </>
        )}
      </div>

      {enregistrer}

      <details className="card">
        <summary>Plus de réglages (facultatif)</summary>
        <label>Œuvres et personnages qui t&apos;ont marqué, avec tes mots</label>
        <textarea
          style={{ minHeight: 90 }}
          value={p.prefs.references}
          onChange={(e) => setPrefs({ references: e.target.value })}
          placeholder="Ex. : Le Seigneur des Anneaux, Dune ; j'aime les personnages qui construisent quelque chose"
        />
        <label>Ce que tu ne veux jamais voir proposé</label>
        <textarea
          style={{ minHeight: 70 }}
          value={p.prefs.refus}
          onChange={(e) => setPrefs({ refus: e.target.value })}
          placeholder="Ex. : pas d'horreur, pas de séries annulées sans fin"
        />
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
        {ecrans && (
          <>
            <label>Langue</label>
            <select value={p.langue} onChange={(e) => setP({ ...p, langue: e.target.value })}>
              <option>indifférent</option>
              <option>VF</option>
              <option>VOSTFR</option>
            </select>
          </>
        )}
        <label>Notes libres</label>
        <textarea style={{ minHeight: 120 }} value={p.texte} onChange={(e) => setP({ ...p, texte: e.target.value })} />
        <div style={{ marginTop: 12 }}>{enregistrer}</div>
      </details>

      {cats.includes("film") && <Letterboxd pseudo={p.prefs.letterboxd ?? ""} onPseudo={(letterboxd) => setPrefs({ letterboxd })} />}

      <SecuriteCompte />

      <div className="actions">
        <button className="ghost" onClick={logout}>
          Se déconnecter
        </button>
      </div>
    </>
  );
}
