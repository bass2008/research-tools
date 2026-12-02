import { forward } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const store = new URL(req.url).searchParams.get("store") === "apple" ? "?store=apple" : "";
  return forward(`/mobile/billing/status${store}`, {source: req, auth: false, optionalAuth: true});
}
