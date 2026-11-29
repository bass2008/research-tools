import { forward, json, readJson } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";

// signing out in the app: the session is already gone, the phone's token is the proof; never the site's cookie
export async function POST(req: Request) {
  if (req.headers.get("X-Arcana-Client") !== "mobile") return json({ detail: "Forbidden origin" }, 403);
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return json({ detail: "JSON required" }, 415);
  return forward("/mobile/push-token/delete", { source: req, method: "POST", body: await readJson(req) });
}
