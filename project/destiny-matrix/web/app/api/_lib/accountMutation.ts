import { sameOrigin } from "./sameOrigin";
import { forward, json, readJson, isNativeSessionRequest } from "./upstream";

/** Cookie-authenticated account actions accept only same-origin JSON requests. */
export async function accountMutation(req: Request, path: string, auth = true, capture = false, method: "POST" | "PUT" = "POST") {
  const native = await isNativeSessionRequest(req);
  if (!sameOrigin(req) && !native) return json({ detail: "Forbidden origin" }, 403);
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return json({ detail: "JSON required" }, 415);
  return forward(path, { source: req, method, auth, optionalAuth: !auth, capture: capture && !native, body: await readJson(req) });
}
