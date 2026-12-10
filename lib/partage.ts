// Liste d'envies partageable (idées cadeaux) : un lien public, sans compte, révocable.
import crypto from "node:crypto";
import { getDb, getUsername, listJournal } from "./db";
import type { JournalEntry } from "./types";

export function tokenPartage(userId: number): string | null {
  const r = getDb().prepare("SELECT token FROM partages WHERE user_id = ?").get(userId) as { token: string } | undefined;
  return r?.token ?? null;
}

/** Crée le lien, ou en crée un nouveau (l'ancien cesse de marcher). */
export function nouveauPartage(userId: number): string {
  const token = crypto.randomBytes(12).toString("base64url");
  getDb().prepare("INSERT OR REPLACE INTO partages (user_id, token) VALUES (?, ?)").run(userId, token);
  return token;
}

export function arreterPartage(userId: number) {
  getDb().prepare("DELETE FROM partages WHERE user_id = ?").run(userId);
}

export interface ListeEnvies {
  pseudo: string;
  envies: Pick<JournalEntry, "categorie" | "titre" | "type" | "possede" | "possede_detail" | "support">[];
}

/** Ce que voit un visiteur du lien : le pseudo et les idées cadeaux, rien d'autre du journal. */
export function listeEnviesPublique(token: string): ListeEnvies | null {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) return null;
  const r = getDb().prepare("SELECT user_id FROM partages WHERE token = ?").get(token) as { user_id: number } | undefined;
  if (!r) return null;
  const pseudo = getUsername(r.user_id);
  if (!pseudo) return null;
  const envies = listJournal(r.user_id)
    .filter((e) => e.cadeau)
    .map(({ categorie, titre, type, possede, possede_detail, support }) => ({ categorie, titre, type, possede, possede_detail, support }));
  return { pseudo, envies };
}
