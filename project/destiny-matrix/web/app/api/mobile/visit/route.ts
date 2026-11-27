import { accountMutation } from "@/app/api/_lib/accountMutation";
import { sameOrigin } from "@/app/api/_lib/sameOrigin";
import { forward, isNativeSessionRequest, json, readJson } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";

// the app's twin of /api/auth/metrika-client: its install, version, AppMetrica and Firebase ids; the country is the API's.
// The app sends it on every launch, before a sign-in too: then it has no session to show, and its launch goes
// without any — never with the site's cookie, which a cross-site form would carry.
export async function POST(req: Request) {
  if (sameOrigin(req) || (await isNativeSessionRequest(req))) return accountMutation(req, "/mobile/visit", false);
  if (req.headers.get("X-Arcana-Client") !== "mobile") return json({ detail: "Forbidden origin" }, 403);
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return json({ detail: "JSON required" }, 415);
  return forward("/mobile/visit", { source: req, method: "POST", body: await readJson(req) });
}
