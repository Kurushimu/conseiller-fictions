// Recos « premium » (Sonnet) limitées, puis « mode éco » (Haiku) : le modèle du business plan.
// SONNET_QUOTA (3 par défaut), SONNET_PERIOD = month (défaut) | day | total,
// ADMIN_USERS = pseudos exemptés, séparés par des virgules (vide par défaut).
import { getDb } from "./db";
import { MODEL, MODEL_ECO } from "./recommend";

export interface Quota {
  quota: number;
  utilisees: number;
  restantes: number;
  illimite: boolean;
  periode: "month" | "day" | "total";
}

const periode = (): Quota["periode"] => {
  const p = process.env.SONNET_PERIOD;
  return p === "day" || p === "total" ? p : "month";
};
const quotaMax = () => {
  const n = Number(process.env.SONNET_QUOTA ?? 3);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 3;
};
const exempte = (username: string) =>
  (process.env.ADMIN_USERS ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .includes(username.toLowerCase());

export function quotaPremium(user: { id: number; username: string }): Quota {
  const p = periode();
  const depuis = p === "month" ? "datetime('now', 'start of month')" : p === "day" ? "datetime('now', 'start of day')" : "'0000-01-01'";
  const { n } = getDb()
    .prepare(`SELECT COUNT(*) AS n FROM reco_history WHERE user_id = ? AND premium = 1 AND created_at >= ${depuis}`)
    .get(user.id) as unknown as { n: number };
  const quota = quotaMax();
  const illimite = exempte(user.username);
  return { quota, utilisees: n, restantes: illimite ? quota : Math.max(0, quota - n), illimite, periode: p };
}

/** Le modèle à utiliser pour la prochaine reco de cette personne. */
export function modelePour(user: { id: number; username: string }): { model: string; premium: boolean } {
  const q = quotaPremium(user);
  const premium = q.illimite || q.restantes > 0;
  return { model: premium ? MODEL : MODEL_ECO, premium };
}