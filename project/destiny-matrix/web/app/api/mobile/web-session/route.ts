import { NextResponse } from "next/server";
import { dropSession, setSession, upstreamUrl } from "../../_lib/upstream";

export const dynamic = "force-dynamic";

// The app's web window starts here: the app's token (a header, never the URL) becomes the site's
// session cookie, so the page shows the same account; without a token the window is signed out.
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("next") ?? "";
  const next = /^\/(ru|en)(\/[^\s\\]*)?$/.test(raw) && !raw.startsWith("//") ? raw : "/";
  const res = new NextResponse(null, { status: 302, headers: { Location: next, "Cache-Control": "no-store, private" } });
  const token = req.headers.get("X-Arcana-Session")?.trim();
  if (!token) return dropSession(res);
  const me = await fetch(upstreamUrl("/auth/me"), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).catch(() => null);
  if (!me?.ok) return dropSession(res);
  setSession(res, token);
  return res;
}
