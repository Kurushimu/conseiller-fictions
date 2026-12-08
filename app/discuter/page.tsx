"use client";

import { useEffect, useRef, useState } from "react";
import { ModeBadge, QuotaLigne, RecoCard } from "@/components/RecoCard";
import { api } from "@/lib/client";
import { MOTIFS_ARRET, type MotifArret, type Profile, type RecommendResult } from "@/lib/types";

interface Action {
  op: "ajouter" | "modifier";
  journal_id: number | null;
  categorie: "film" | "serie" | "livre";
  titre: string;
  annee: number | null;
  statut: string | null;
  note: number | null;
  progression: string | null;
  motif_arret: MotifArret | null;
  plu: string | null;
  deplu: string | null;
  resume: string;
  tmdb_id: number | null;
  tmdb_media: "movie" | "tv" | null;
  poster: string | null;
  etat?: "applique" | "ignore" | "erreur";
}
interface Message {
  role: "user" | "assistant";
  content: string;
  actions?: Action[];
  reco?: RecommendResult | null;
  note?: string | null;
}

const CLE = "conseiller-discussion";
const EXEMPLES = ["J'ai vu Dune 2, adoré, 9/10, la fin un peu rapide", "Aide-moi à noter mes œuvres", "Un film pour ce soir, cerveau éteint"];

/** Ce que l'assistant renvoie à l'API pour garder le fil : sa réponse et les changements qu'il a proposés. */
const pourApi = (m: Message) => ({
  role: m.role,
  content:
    m.content +
    (m.actions?.length
      ? `\n[Proposé : ${m.actions.map((a) => `${a.resume} (${a.etat === "applique" ? "validé" : a.etat === "ignore" ? "refusé" : "en attente"})`).join(" ; ")}]`
      : "") +
    (m.reco ? `\n[Recos montrées : ${m.reco.recommandations.map((r) => r.titre_vf).join(", ")}]` : ""),
});

function Carte({ a, onFait }: { a: Action; onFait: (etat: Action["etat"]) => void }) {
  const [envoi, setEnvoi] = useState(false);
  async function appliquer() {
    setEnvoi(true);
    const ok = await api("/api/chat/appliquer", { method: "POST", body: JSON.stringify(a) }).then(
      () => true,
      () => false,
    );
    onFait(ok ? "applique" : "erreur");
  }
  const details = [
    a.statut,
    a.note !== null ? `${a.note}/10` : null,
    a.progression,
    a.motif_arret ? MOTIFS_ARRET[a.motif_arret] : null,
    a.plu && `👍 ${a.plu}`,
    a.deplu && `👎 ${a.deplu}`,
  ].filter(Boolean);
  return (
    <div style={{ display: "flex", gap: 10, border: "1px solid var(--line)", borderRadius: 10, padding: 8, marginTop: 8 }}>
      {a.poster && <img src={a.poster} alt="" style={{ width: 48, borderRadius: 4, alignSelf: "flex-start" }} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="muted">{a.op === "ajouter" ? "Ajouter au journal" : "Mettre à jour"}</div>
        <strong>
          {a.titre}
          {a.annee && !a.titre.includes(String(a.annee)) ? ` (${a.annee})` : ""}
        </strong>
        <div style={{ fontSize: ".85rem" }}>{details.join(" · ")}</div>
        {a.etat ? (
          <div className="muted" style={{ marginTop: 4 }}>
            {a.etat === "applique" ? "✓ Enregistré" : a.etat === "ignore" ? "Ignoré" : "Erreur, réessaie plus tard"}
          </div>
        ) : (
          <div className="actions">
            <button onClick={appliquer} disabled={envoi}>
              Valider
            </button>
            <button className="ghost" onClick={() => onFait("ignore")} disabled={envoi}>
              Ignorer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Discuter() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [saisie, setSaisie] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [mine, setMine] = useState<string[]>([]);
  const bas = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setMessages(JSON.parse(localStorage.getItem(CLE) ?? "[]"));
    } catch {}
    api<Profile>("/api/profile").then((p) => setMine(p.plateformes ?? []), () => {});
  }, []);
  useEffect(() => {
    localStorage.setItem(CLE, JSON.stringify(messages.slice(-40)));
    bas.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function envoyer(texte: string) {
    if (!texte.trim() || envoi) return;
    const suite = [...messages, { role: "user" as const, content: texte.trim() }];
    setMessages(suite);
    setSaisie("");
    setEnvoi(true);
    setErreur("");
    try {
      const r = await api<{ reponse: string; actions: Action[]; reco: RecommendResult | null; note: string | null }>("/api/chat", {
        method: "POST",
        body: JSON.stringify({ messages: suite.map(pourApi) }),
      });
      setMessages([...suite, { role: "assistant", content: r.reponse, actions: r.actions, reco: r.reco, note: r.note }]);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur");
    } finally {
      setEnvoi(false);
    }
  }

  const marquer = (i: number, j: number, etat: Action["etat"]) =>
    setMessages((ms) => ms.map((m, k) => (k === i ? { ...m, actions: m.actions?.map((a, l) => (l === j ? { ...a, etat } : a)) } : m)));

  return (
    <>
      <h1>Discuter</h1>
      <p className="sub">
        Raconte ce que tu as vu ou lu, même en partie, demande une reco, ou dis « aide-moi à noter mes œuvres ». Rien ne change dans ton
        journal sans que tu valides la carte.
      </p>

      {messages.map((m, i) => (
        <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", marginTop: 10 }}>
          <div
            style={{
              maxWidth: m.reco ? "100%" : "85%",
              width: m.reco ? "100%" : undefined,
              background: m.role === "user" ? "var(--accent)" : "var(--card)",
              color: m.role === "user" ? "#1a1400" : undefined,
              borderRadius: 14,
              padding: "8px 12px",
              whiteSpace: "pre-wrap",
            }}
          >
            {m.content}
            {m.actions?.map((a, j) => <Carte key={j} a={a} onFait={(etat) => marquer(i, j, etat)} />)}
            {m.note && <p className="muted">{m.note}</p>}
            {m.reco && (
              <div style={{ whiteSpace: "normal" }}>
                <ModeBadge mode={m.reco.mode} />
                {m.reco.mot_du_conseiller && <p>{m.reco.mot_du_conseiller}</p>}
                {m.reco.recommandations.map((r) => (
                  <RecoCard key={r.slot + r.titre_vf} r={r} mine={mine} />
                ))}
                {m.reco.quota && <QuotaLigne q={m.reco.quota} />}
                {m.reco.rappel_liste && <p>📌 Dans ta liste « À voir », ça colle aussi : {m.reco.rappel_liste}</p>}
              </div>
            )}
          </div>
        </div>
      ))}
      {envoi && <p className="muted">{messages[messages.length - 1]?.content.length ? "Je réfléchis… (une reco peut prendre 30 secondes)" : ""}</p>}
      {erreur && <p className="error">{erreur}</p>}
      <div ref={bas} />

      {!messages.length && (
        <div className="chips" style={{ marginTop: 12 }}>
          {EXEMPLES.map((x) => (
            <button key={x} className="chip" onClick={() => envoyer(x)}>
              {x}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 6, marginTop: 12, position: "sticky", bottom: 64, background: "var(--bg)", paddingTop: 6 }}>
        <textarea
          value={saisie}
          onChange={(e) => setSaisie(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              envoyer(saisie);
            }
          }}
          placeholder="Écris ici…"
          style={{ minHeight: 44, flex: 1 }}
        />
        <button onClick={() => envoyer(saisie)} disabled={envoi || !saisie.trim()}>
          Envoyer
        </button>
      </div>
      {messages.length > 0 && (
        <button className="ghost" style={{ marginTop: 8 }} onClick={() => setMessages([])}>
          Nouvelle discussion
        </button>
      )}
    </>
  );
}
