import { NextResponse } from "next/server";
import { upstreamFailure, upstreamRefused } from "../../_lib/failures";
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
  const started = Date.now();
  const me = await fetch(upstreamUrl("/auth/me"), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
    .catch((error: unknown) => { upstreamFailure("web-session", "GET", "/auth/me", started, error); return null; });
  // only the API's own refusal ends the session: an outage used to send a signed-in buyer to the payment as a guest,
  // while every later request checks the token anyway
  if (me && (me.status === 401 || me.status === 403)) return dropSession(res);
  if (me && !me.ok) upstreamRefused("web-session", "GET", "/auth/me", me.status, "сессия оставлена");
  setSession(res, token);
  return res;
}
