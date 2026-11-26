import { forward, json, readJson } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";
// ?login= of a letter's link (api/app/mail.py signed) opened in the app: the site's middleware.ts does the same with a cookie
export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return json({ detail: "JSON required" }, 415);
  const { token } = await readJson(req);
  if (typeof token !== "string" || token.length < 20 || token.length > 2048) return json({ detail: "Invalid sign-in link" }, 400);
  return forward("/auth/mail-login", { source: req, method: "POST", body: { token } });
}
