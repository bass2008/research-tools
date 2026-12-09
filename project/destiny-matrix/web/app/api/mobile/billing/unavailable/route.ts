import { sameOrigin } from "@/app/api/_lib/sameOrigin";
import { forward, json, readJson } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";

// the Google build's loud failure of Google Play (mobile/src/state/Billing.tsx): a guest sends it too, so no session
// goes with it; the API throttles the letters to the admins (api/app/billing_alerts.py)
export async function POST(req: Request) {
  if (!sameOrigin(req) && req.headers.get("X-Arcana-Client") !== "mobile") return json({ detail: "Forbidden origin" }, 403);
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return json({ detail: "JSON required" }, 415);
  return forward("/mobile/billing/unavailable", { source: req, method: "POST", body: await readJson(req) });
}
