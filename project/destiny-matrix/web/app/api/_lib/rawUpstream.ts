import { requestSiteHeaders } from "@/lib/siteProfile.server";
import { trustedClientIp, upstreamUrl } from "./upstream";

// byte for byte, with chosen headers: the app checks the signature of the update manifest over its exact body
export async function rawForward(req: Request, path: string, ask: string[], answer: string[]): Promise<Response> {
  const headers: Record<string, string> = { ...await requestSiteHeaders(req) };
  for (const name of ask) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }
  const ip = trustedClientIp(req);
  if (ip) headers["X-Real-IP"] = ip;
  let res: Response;
  try {
    res = await fetch(upstreamUrl(path), { headers, cache: "no-store" });
  } catch {
    return new Response(null, { status: 502 });
  }
  const out = new Headers();
  for (const name of answer) {
    const value = res.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(res.status === 204 ? null : await res.arrayBuffer(), { status: res.status, headers: out });
}
