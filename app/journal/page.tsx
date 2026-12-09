"use client";

import { useEffect, useState } from "react";
import Annuler from "@/components/Annuler";
import ListeEnvies from "@/components/ListeEnvies";
import Nettoyage from "@/components/Nettoyage";
import { api } from "@/lib/client";
import { MOTIFS_ARRET, STATUTS, STATUTS_PARTIELS, TYPES, type Categorie, type JournalEntry, type JournalInput, type MotifArret } from "@/lib/types";
import { STATUT_CLASS } from "@/lib/ui";

const ONGLETS: { cat: Categorie; label: string }[] = [
  { cat: "film", label: "Films" },
  { cat: "serie", label: "Séries" },
  { cat: "livre", label: "Livres" },
];

const vide = (categorie: Categorie): JournalInput => ({
  categorie,
  titre: "",
  type: TYPES[categorie][0],
  statut: categorie === "livre" ? "Lu" : "Vu",
  progression: null,
  note: null,
  plu: null,
  deplu: null,
  possede: false,
  support: null,
  possede_detail: null,
  tmdb_id: null,
  tmdb_media: null,
  cadeau: false,
});

/** Saisie guidée : saison/épisode (saisons TMDB), tome/chapitre, ou minute pour un film. */
function Progression({ entree, onChange }: { entree: JournalInput; onChange: (p: string) => void }) {
  const [saisons, setSaisons] = useState<{ saison: number; episodes: number }[]>([]);
  const nums = (entree.progression ?? "").match(/\d+/g)?.map(Number) ?? [];
  const [a, setA] = useState<number | "">(nums[0] ?? "");
  const [b, setB] = useState<number | "">(nums[1] ?? "");
  useEffect(() => {
    if (entree.categorie === "serie" && entree.tmdb_id && entree.tmdb_media === "tv") {
      fetch(`/api/tmdb/saisons?id=${entree.tmdb_id}`)
        .then((r) => (r.ok ? r.json() : []))
        .then(setSaisons, () => {});
    }
  }, [entree.categorie, entree.tmdb_id, entree.tmdb_media]);

  const maj = (x: number | "", y: number | "") => {
    setA(x);
    setB(y);
    if (x === "") return;
    if (entree.categorie === "serie") onChange(`Saison ${x}${y !== "" ? `, épisode ${y}` : ""}`);
    else if (entree.categorie === "livre") onChange(`Tome ${x}${y !== "" ? `, chapitre ${y}` : ""}`);
    else onChange(`${x} min${y !== "" ? ` sur ${y} min` : ""}`);
  };
  const lib =
    entree.categorie === "serie" ? ["Saison", "Épisode"] : entree.categorie === "livre" ? ["Tome", "Chapitre"] : ["Arrêté à (min)", "Durée (min)"];
  const maxEp = saisons.find((s) => s.saison === a)?.episodes;
  const num = (v: string) => (v === "" ? "" : Math.max(0, Number(v)));
  return (
    <div className="row">
      <div className="grow">
        <label>{lib[0]}</label>
        {saisons.length ? (
          <select value={a} onChange={(x) => maj(num(x.target.value), "")}>
            <option value="">—</option>
            {saisons.map((s) => (
              <option key={s.saison} value={s.saison}>
                Saison {s.saison} ({s.episodes} ép.)
              </option>
            ))}
          </select>
        ) : (
          <input type="number" min={0} value={a} onChange={(x) => maj(num(x.target.value), b)} />
        )}
      </div>
      <div className="grow">
        <label>
          {lib[1]}
          {maxEp ? ` (sur ${maxEp})` : ""}
        </label>
        <input type="number" min={0} max={maxEp} value={b} onChange={(x) => maj(a, num(x.target.value))} />
      </div>
    </div>
  );
}

function Editeur({ entry, onDone }: { entry: JournalInput & { id?: number }; onDone: () => void }) {
  const [e, setE] = useState(entry);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof JournalInput>(k: K, v: JournalInput[K]) => setE({ ...e, [k]: v });

  async function save() {
    try {
      if (e.id) await api(`/api/journal/${e.id}`, { method: "PUT", body: JSON.stringify(e) });
      else await api("/api/journal", { method: "POST", body: JSON.stringify(e) });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function remove() {
    if (!e.id) return;
    await api(`/api/journal/${e.id}`, { method: "DELETE" });
    onDone();
  }

  return (
    <div className="card">
      <label>Titre</label>
      <input value={e.titre} onChange={(x) => set("titre", x.target.value)} autoFocus />
      <div className="row">
        <div className="grow">
          <label>Type</label>
          <select value={e.type ?? ""} onChange={(x) => set("type", x.target.value)}>
            {TYPES[e.categorie].map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div className="grow">
          <label>Statut</label>
          <select value={e.statut} onChange={(x) => set("statut", x.target.value as JournalInput["statut"])}>
            {STATUTS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
      </div>
      {STATUTS_PARTIELS.includes(e.statut) && (
        <>
          <Progression entree={e} onChange={(p) => set("progression", p)} />
          <label>Pourquoi tu t&apos;es arrêté ?</label>
          <div className="chips">
            {(Object.keys(MOTIFS_ARRET) as MotifArret[]).map((m) => (
              <button key={m} className={`chip ${e.motif_arret === m ? (m === "pas_aime" ? "off" : "on") : ""}`} onClick={() => set("motif_arret", e.motif_arret === m ? null : m)}>
                {MOTIFS_ARRET[m]}
              </button>
            ))}
          </div>
        </>
      )}
      <label>Où j&apos;en suis</label>
      <input value={e.progression ?? ""} onChange={(x) => set("progression", x.target.value)} placeholder="Ex. : Saison 2, épisode 4 · Tome 6, chapitre 3" />
      <label>Note /10</label>
      <input type="number" min={0} max={10} step={0.5} value={e.note ?? ""} onChange={(x) => set("note", x.target.value === "" ? null : Number(x.target.value))} />
      <label>Ce qui m&apos;a plu</label>
      <textarea style={{ minHeight: 60 }} value={e.plu ?? ""} onChange={(x) => set("plu", x.target.value)} />
      <label>Ce qui m&apos;a déplu</label>
      <textarea style={{ minHeight: 60 }} value={e.deplu ?? ""} onChange={(x) => set("deplu", x.target.value)} />
      <label className="row" style={{ color: "var(--text)" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={e.possede} onChange={(x) => set("possede", x.target.checked)} />
        📦 Je le possède
      </label>
      {e.possede && (
        <div className="row">
          <div className="grow">
            <label>Support</label>
            <input value={e.support ?? ""} onChange={(x) => set("support", x.target.value)} placeholder="Blu-ray, tomes papier, intégrale…" />
          </div>
          <div className="grow">
            <label>Ce que je possède</label>
            <input value={e.possede_detail ?? ""} onChange={(x) => set("possede_detail", x.target.value)} placeholder="Tomes 1 à 5…" />
          </div>
        </div>
      )}
      <label className="row" style={{ color: "var(--text)" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={Boolean(e.cadeau)} onChange={(x) => set("cadeau", x.target.checked)} />
        🎁 Idée cadeau (dans ma liste d&apos;envies partageable)
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button onClick={save}>Enregistrer</button>
        <button className="ghost" onClick={onDone}>Annuler</button>
        {e.id && <button className="danger" onClick={remove}>Supprimer</button>}
      </div>
    </div>
  );
}

export default function Journal() {
  const [cat, setCat] = useState<Categorie>("film");
  const [items, setItems] = useState<JournalEntry[]>([]);
  const [edit, setEdit] = useState<(JournalInput & { id?: number }) | null>(null);
  const [filtre, setFiltre] = useState<"tout" | "collection" | "cadeau">("tout");
  const [modifs, setModifs] = useState(0);

  const load = () => {
    setModifs((n) => n + 1);
    return api<JournalEntry[]>("/api/journal").then(setItems, () => {});
  };
  useEffect(() => {
    load();
  }, []);

  const garde = (i: JournalEntry) => (filtre === "collection" ? i.possede : filtre === "cadeau" ? Boolean(i.cadeau) : true);
  const visibles = items.filter(garde);
  const rows = visibles.filter((i) => i.categorie === cat);
  const nbCollection = items.filter((i) => i.possede).length;
  const nbCadeaux = items.filter((i) => i.cadeau).length;
  const introuvable = (i: JournalEntry) => i.categorie !== "livre" && i.tmdb_checked && !i.tmdb_id && !i.tmdb_collection;
  const nbIntrouvables = items.filter(introuvable).length;

  return (
    <>
      <h1>Mon journal</h1>
      <p className="sub">Ce que tu as vu, lu, commencé ou envie de découvrir. Le conseiller s&apos;en sert à chaque demande.{" "}
        <a href="/profil#letterboxd">Importer depuis Letterboxd</a></p>
      <Annuler rafraichir={modifs} onFini={load} />
      <Nettoyage onFini={load} />
      {nbIntrouvables > 0 && (
        <p className="muted">
          ⚠️ {nbIntrouvables} œuvre(s) pas trouvée(s) sur TMDB : le conseiller risque de te les reproposer.
          Corrige leur titre (titre exact, éventuellement avec l&apos;année entre parenthèses, une œuvre par ligne plutôt qu&apos;une saga entière).
        </p>
      )}
      <ListeEnvies nb={nbCadeaux} />
      <div className="chips" style={{ marginBottom: 0 }}>
        <button className={`chip ${filtre === "tout" ? "on" : ""}`} onClick={() => setFiltre("tout")}>
          Tout
        </button>
        <button className={`chip ${filtre === "collection" ? "on" : ""}`} onClick={() => setFiltre(filtre === "collection" ? "tout" : "collection")}>
          📦 Ma collection ({nbCollection})
        </button>
        <button className={`chip ${filtre === "cadeau" ? "on" : ""}`} onClick={() => setFiltre(filtre === "cadeau" ? "tout" : "cadeau")}>
          🎁 Idées cadeaux ({nbCadeaux})
        </button>
      </div>
      <div className="tabs">
        {ONGLETS.map((o) => (
          <button key={o.cat} className={cat === o.cat ? "" : "ghost"} onClick={() => { setCat(o.cat); setEdit(null); }}>
            {o.label} ({visibles.filter((i) => i.categorie === o.cat).length})
          </button>
        ))}
      </div>
      {edit ? (
        <Editeur key={edit.id ?? "new"} entry={edit} onDone={() => { setEdit(null); load(); }} />
      ) : (
        <button style={{ width: "100%" }} onClick={() => setEdit(vide(cat))}>+ Ajouter</button>
      )}
      {rows.map((r) => (
        <button key={r.id} className="entry" onClick={() => setEdit(r)}>
          <strong>{r.titre}</strong>
          <span className={`status st-${STATUT_CLASS[r.statut]}`}>{r.statut}</span>
          {r.note !== null && <span className="muted"> · {r.note}/10</span>}
          {r.possede && <span> · 📦</span>}
          {r.cadeau && <span> · 🎁</span>}
          {filtre === "collection" && (r.support || r.possede_detail) && (
            <div className="muted">📦 {[r.support, r.possede_detail].filter(Boolean).join(" · ")}</div>
          )}
          {introuvable(r) && <span className="muted"> · ⚠️ pas trouvé sur TMDB</span>}
          {(r.progression || r.motif_arret) && <div className="muted">{[r.progression, r.motif_arret && (r.motif_arret === "decroche" ? "💤 décroché" : "👎 pas aimé")].filter(Boolean).join(" · ")}</div>}
        </button>
      ))}
      {rows.length === 0 && (
        <p className="muted">
          {filtre === "collection"
            ? "Rien dans ta collection ici. Coche « 📦 Je le possède » sur une œuvre."
            : filtre === "cadeau"
              ? "Aucune idée cadeau ici. Coche « 🎁 Idée cadeau » sur une œuvre."
              : "Rien ici pour l'instant."}
        </p>
      )}
    </>
  );
}
