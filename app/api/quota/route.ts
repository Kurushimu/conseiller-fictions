import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { quotaPremium } from "@/lib/quota";

export const runtime = "nodejs";

/** Recos premium restantes (Sonnet) avant le mode éco. */
export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json(quotaPremium(user));
}