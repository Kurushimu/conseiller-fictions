"use client";

import { useEffect, useState } from "react";
import Nettoyage from "@/components/Nettoyage";
import { api } from "@/lib/client";
import { STATUTS, TYPES, type Categorie, type JournalEntry, type JournalInput } from "@/lib/types";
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
});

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
      <label>Où j&apos;en suis</label>
      <input value={e.progression ?? ""} onChange={(x) => set("progression", x.target.value)} placeholder="Ex. : début du tome 6, saison 2 épisode 4" />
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

  const load = () => api<JournalEntry[]>("/api/journal").then(setItems, () => {});
  useEffect(() => {
    load();
  }, []);

  const rows = items.filter((i) => i.categorie === cat);
  const introuvable = (i: JournalEntry) => i.categorie !== "livre" && i.tmdb_checked && !i.tmdb_id && !i.tmdb_collection;
  const nbIntrouvables = items.filter(introuvable).length;

  return (
    <>
      <h1>Mon journal</h1>
      <p className="sub">Ce que tu as vu, lu, commencé ou envie de découvrir. Le conseiller s&apos;en sert à chaque demande.{" "}
        <a href="/profil#letterboxd">Importer depuis Letterboxd</a></p>
      <Nettoyage onFini={load} />
      {nbIntrouvables > 0 && (
        <p className="muted">
          ⚠️ {nbIntrouvables} œuvre(s) pas trouvée(s) sur TMDB : le conseiller risque de te les reproposer.
          Corrige leur titre (titre exact, éventuellement avec l&apos;année entre parenthèses, une œuvre par ligne plutôt qu&apos;une saga entière).
        </p>
      )}
      <div className="tabs">
        {ONGLETS.map((o) => (
          <button key={o.cat} className={cat === o.cat ? "" : "ghost"} onClick={() => { setCat(o.cat); setEdit(null); }}>
            {o.label} ({items.filter((i) => i.categorie === o.cat).length})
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
          {introuvable(r) && <span className="muted"> · ⚠️ pas trouvé sur TMDB</span>}
          {r.progression && <div className="muted">{r.progression}</div>}
        </button>
      ))}
      {rows.length === 0 && <p className="muted">Rien ici pour l&apos;instant.</p>}
    </>
  );
}
