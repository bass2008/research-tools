import { requestSiteHeaders } from "@/lib/siteProfile.server";
import { upstreamUrl } from "./upstream";

/**
 * Приём уведомления от платёжного провайдера. Банк ждёт ровно «OK» с кодом 200, иначе повторяет
 * уведомление сутками; ответ апстрима наружу не отдаём — провайдеру важен только факт приёма.
 */
export async function acceptNotification(req: Request, path: string): Promise<Response> {
  const raw = await req.text();
  // Robokassa posts a form and expects "OK<InvId>" back: the api returns that text as "reply"
  const form = (req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded");
  let reply = "OK";
  try {
    const res = await fetch(upstreamUrl(path), {
      method: "POST",
      headers: { "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json", ...await requestSiteHeaders(req) },
      body: raw,
      cache: "no-store",
    });
    if (!res.ok) return new Response("FAIL", { status: res.status >= 500 ? 502 : res.status });
    const body: unknown = await res.json().catch(() => null);
    const given = body && typeof body === "object" ? (body as { reply?: unknown }).reply : undefined;
    if (typeof given === "string" && given) reply = given;
  } catch {
    return new Response("FAIL", { status: 502 });
  }
  return new Response(reply, { status: 200, headers: { "Content-Type": "text/plain" } });
}
