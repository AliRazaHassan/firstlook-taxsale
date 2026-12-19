import { NextResponse } from "next/server";
import { accountsMode, clearedCookies, sameOrigin, sessionToken } from "@/lib/accounts/config";
import { endSession } from "@/lib/accounts/store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Cross-site request refused." }, { status: 403 });
  const token = sessionToken(request);
  if (token && accountsMode() !== "unavailable") {
    await endSession(token).catch((err) => console.error("[auth] logout failed", err));
  }
  const res = NextResponse.json({ ok: true });
  for (const c of clearedCookies()) res.headers.append("set-cookie", c);
  return res;
}
