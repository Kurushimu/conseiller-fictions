import "server-only";
// Comptes simples pour une poignée de testeurs : pseudo + mot de passe,
// session dans un cookie signé. Pas d'e-mail : mot de passe oublié via lib/recup.ts.
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getUsername } from "./db";

const COOKIE = "session";
const DUREE_JOURS = 30;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET manquant ou trop court dans .env.local (voir le README).");
  return s;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function checkPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  const hash = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 32);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, "hex"));
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

export async function startSession(userId: number) {
  const exp = Date.now() + DUREE_JOURS * 86400_000;
  const payload = `${userId}.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DUREE_JOURS * 86400,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** L'utilisateur connecté, ou null. */
export async function currentUser(): Promise<{ id: number; username: string } | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [uid, exp, sig] = raw.split(".");
  const payload = `${uid}.${exp}`;
  const expected = sign(payload);
  if (!sig || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now()) return null;
  const username = getUsername(Number(uid));
  return username ? { id: Number(uid), username } : null;
}

export function validInviteCode(code: unknown): boolean {
  const expected = process.env.INVITE_CODE;
  if (!expected || typeof code !== "string") return false;
  const a = Buffer.from(code.trim());
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
