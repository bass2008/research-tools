import { accountMutation } from "@/app/api/_lib/accountMutation";
import { sameOrigin } from "@/app/api/_lib/sameOrigin";
import { forward, isNativeSessionRequest, json, readJson } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";

// the visit's time on screen so far (../../route.ts): sent as the visit is, with the app's session or without any
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^\d{1,12}$/.test(id)) return json({ detail: "Not found" }, 404);
  const path = `/mobile/visit/${id}/time`;
  if (sameOrigin(req) || (await isNativeSessionRequest(req))) return accountMutation(req, path, false);
  if (req.headers.get("X-Arcana-Client") !== "mobile") return json({ detail: "Forbidden origin" }, 403);
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return json({ detail: "JSON required" }, 415);
  return forward(path, { source: req, method: "POST", body: await readJson(req) });
}
