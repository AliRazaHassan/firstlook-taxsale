import { NextResponse } from "next/server";
import { accountsMode, clearedCookies, currentUser, sameOrigin } from "@/lib/accounts/config";
import { deleteUser } from "@/lib/accounts/store";

export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };

/** Who is signed in, and whether sign-in is offered at all. */
export async function GET(request: Request) {
  const mode = accountsMode();
  try {
    const user = await currentUser(request);
    return NextResponse.json({ mode, user: user ? { email: user.email } : null }, { headers: noStore });
  } catch (err) {
    console.error("[auth] me failed", err);
    return NextResponse.json({ mode, user: null, error: "Could not check the session." }, { status: 500, headers: noStore });
  }
}

/** Deletes the account and everything synced to it. Data saved in this browser stays. */
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Cross-site request refused." }, { status: 403 });
  const user = await currentUser(request).catch(() => null);
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  await deleteUser(user.id);
  const res = NextResponse.json({ ok: true, deleted: true });
  for (const c of clearedCookies()) res.headers.append("set-cookie", c);
  return res;
}
