import { NextResponse } from "next/server";
import { MAIL_LOGIN_HEADER, MAIL_RETURN_HEADER } from "@/lib/mailLogin";
import { forward, setSession } from "../../_lib/upstream";

export const dynamic = "force-dynamic";

// Reached only through middleware.ts, which moves ?login= of a letter's link into these headers.
export async function GET(req: Request) {
  const token = req.headers.get(MAIL_LOGIN_HEADER) ?? "";
  const to = req.headers.get(MAIL_RETURN_HEADER) ?? "/";
  const target = to.startsWith("/") && !to.startsWith("//") && !to.startsWith("/\\") ? to : "/";
  const out = new NextResponse(null, { status: 303, headers: { Location: target, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });
  if (!token) return out;
  const reply = await forward("/auth/mail-login", { method: "POST", body: { token }, source: req });
  if (reply.ok) {
    const { token: session } = await reply.json() as { token?: unknown };
    if (typeof session === "string" && session) setSession(out, session);
  }
  return out;
}
