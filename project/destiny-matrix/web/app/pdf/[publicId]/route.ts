import { NextResponse } from "next/server";
import { forward } from "@/app/api/_lib/upstream";

export const dynamic = "force-dynamic";

// The short download link of an individual reading: it never expires, and each visit is sent on to a
// fresh signed link of the stored PDF (printing it first if needed).
export async function GET(req: Request, ctx: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await ctx.params;
  const reply = await forward(`/individual-readings/public/${encodeURIComponent(publicId)}/pdf`, { source: req, method: "POST", body: {} });
  const body = await reply.json().catch(() => ({})) as { url?: string; detail?: string };
  if (!reply.ok || !body.url) {
    return new Response(body.detail ?? "PDF недоступен.", {
      status: reply.status === 200 ? 502 : reply.status,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }
  const out = NextResponse.redirect(new URL(body.url, req.url), 302);
  out.headers.set("Cache-Control", "no-store");
  out.headers.set("X-Robots-Tag", "noindex, nofollow");
  return out;
}
