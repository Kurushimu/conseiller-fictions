"use client";

import { useCallback, useEffect, useState } from "react";

interface Oeuvre {
  titre: string;
  titre_vo: string;
  annee: number | null;
  media: "movie" | "tv";
  poster: string | null;
}
interface Etat {
  repondus: number;
  objectif: number;
  prochain: { id: number; axe: string; a: Oeuvre; b: Oeuvre } | null;
  resume?: string | null;
  error?: string;
}

async function appel(url: string, init?: RequestInit): Promise<Etat & { usage?: unknown }> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json" } });
  if (res.status === 401) window.location.href = "/login";
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Erreur");
  return data;
}

function Affiche({ o, vu, onVu, onChoisir, actif }: { o: Oeuvre; vu: boolean; onVu: () => void; onChoisir: () => void; actif: boolean }) {
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      <button
        onClick={onChoisir}
        disabled={!actif}
        style={{ padding: 0, background: "none", border: "2px solid var(--line)", borderRadius: 10, overflow: "hidden", cursor: "pointer" }}
        aria-label={`Je préfère ${o.titre}`}
      >
        {o.poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={o.poster} alt="" style={{ width: "100%", aspectRatio: "2 / 3", objectFit: "cover", display: "block", opacity: vu ? 1 : 0.55 }} />
        ) : (
          <div style={{ aspectRatio: "2 / 3", display: "grid", placeItems: "center", padding: 8 }}>{o.titre}</div>
        )}
      </button>
      <strong style={{ fontSize: ".9rem", lineHeight: 1.2 }}>{o.titre}</strong>
      <span className="muted">
        {o.media === "movie" ? "Film" : "Série"}
        {o.annee ? ` · ${o.annee}` : ""}
        {o.titre_vo && o.titre_vo !== o.titre ? ` · ${o.titre_vo}` : ""}
      </span>
      <button className={`chip ${vu ? "" : "off"}`} onClick={onVu} disabled={!actif} style={{ alignSelf: "flex-start" }}>
        {vu ? "Vu ✓" : "Pas vu"}
      </button>
    </div>
  );
}

export default function Duels() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [vuA, setVuA] = useState(true);
  const [vuB, setVuB] = useState(true);
  const [occupe, setOccupe] = useState(true);
  const [erreur, setErreur] = useState("");
  const [resume, setResume] = useState("");

  const charger = useCallback(async (init?: RequestInit) => {
    setOccupe(true);
    setErreur("");
    try {
      const e = await appel("/api/duels", init);
      setEtat(e);
      if (e.resume) setResume(e.resume);
      setVuA(true);
      setVuB(true);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur");
    } finally {
      setOccupe(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const repondre = (choix: "a" | "b" | "deux" | "aucun" | "passe") =>
    etat?.prochain && charger({ method: "POST", body: JSON.stringify({ id: etat.prochain.id, choix, vu_a: vuA, vu_b: vuB }) });

  async function majProfil() {
    setOccupe(true);
    setErreur("");
    try {
      const r = (await appel("/api/duels/synthese", { method: "POST" })) as unknown as { resume: string };
      setResume(r.resume);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur");
    } finally {
      setOccupe(false);
    }
  }

  const d = etat?.prochain;
  const n = etat?.repondus ?? 0;
  const obj = etat?.objectif ?? 50;

  return (
    <>
      <h1>Tu préfères… ?</h1>
      <p className="sub">
        Touche l&apos;affiche que tu préfères. Pas vu ? Dis-le sous l&apos;affiche, et choisis celle qui te tente le plus. Tu peux
        t&apos;arrêter quand tu veux et reprendre plus tard.
      </p>

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".85rem" }}>
          <span>
            {Math.min(n, obj)} / {obj} duels
          </span>
          {n >= obj && <span>Objectif atteint ✓</span>}
        </div>
        <div style={{ height: 6, borderRadius: 3, background: "var(--line)", marginTop: 6, overflow: "hidden" }}>
          <div style={{ width: `${Math.min(100, (n / obj) * 100)}%`, height: "100%", background: "var(--accent)" }} />
        </div>
      </div>

      {resume && (
        <div className="card">
          <h2>Ton profil est à jour</h2>
          <p>{resume}</p>
          <p className="muted">
            Tes préférés sont dans « Tes œuvres de référence » et les sous-genres sont cochés dans <a href="/profil">ton profil</a>. Les
            œuvres vues sont dans ton journal.
          </p>
        </div>
      )}

      {erreur && <p className="error">{erreur}</p>}

      {d ? (
        <div className="card">
          <p className="muted" style={{ marginTop: 0 }}>
            {d.axe}
          </p>
          <div style={{ display: "flex", gap: 12 }}>
            <Affiche o={d.a} vu={vuA} onVu={() => setVuA(!vuA)} onChoisir={() => repondre("a")} actif={!occupe} />
            <Affiche o={d.b} vu={vuB} onVu={() => setVuB(!vuB)} onChoisir={() => repondre("b")} actif={!occupe} />
          </div>
          <div className="actions">
            <button className="ghost" disabled={occupe} onClick={() => repondre("deux")}>
              Les deux
            </button>
            <button className="ghost" disabled={occupe} onClick={() => repondre("aucun")}>
              Aucun des deux
            </button>
            <button className="ghost" disabled={occupe} onClick={() => repondre("passe")}>
              Je ne connais aucun des deux
            </button>
          </div>
          {occupe && <p className="muted">Un instant…</p>}
        </div>
      ) : (
        occupe && <p className="muted">Je prépare tes duels (une vingtaine de secondes la première fois)…</p>
      )}

      {n >= 10 && n < obj && !resume && (
        <div className="actions">
          <button className="ghost" disabled={occupe} onClick={majProfil}>
            M&apos;arrêter là et mettre à jour mon profil
          </button>
        </div>
      )}
    </>
  );
}
