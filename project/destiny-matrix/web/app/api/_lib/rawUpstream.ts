import { requestSiteHeaders } from "@/lib/siteProfile.server";
import { upstreamFailure } from "./failures";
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
  const started = Date.now();
  try {
    // a redirect (an update file in the bucket) goes to the app as it is, not downloaded here
    res = await fetch(upstreamUrl(path), { headers, cache: "no-store", redirect: "manual" });
  } catch (error) {
    upstreamFailure("raw", "GET", path, started, error);
    return new Response(null, { status: 502 });
  }
  const out = new Headers();
  for (const name of answer) {
    const value = res.headers.get(name);
    if (value) out.set(name, value);
  }
  const empty = res.status === 204 || (res.status >= 300 && res.status < 400);
  return new Response(empty ? null : await res.arrayBuffer(), { status: res.status, headers: out });
}
