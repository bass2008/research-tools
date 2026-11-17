import { APP_SCHEME } from "@/lib/inApp";

export const dynamic = "force-dynamic";

// The bank's success/fail address for purchases made in the app: a server redirect in the bank's
// own navigation chain is what a browser tab lets through to the app's scheme.
export function GET(req: Request) {
  const url = new URL(req.url);
  const order = url.searchParams.get("order") ?? "";
  const outcome = url.searchParams.get("outcome") === "done" ? "done" : "fail";
  const query = /^arcana-\d+-[0-9a-f]{8}$/.test(order) ? `?order=${order}` : "";
  return new Response(null, { status: 302, headers: { Location: `${APP_SCHEME}://pay/${outcome}${query}`, "Cache-Control": "no-store" } });
}
