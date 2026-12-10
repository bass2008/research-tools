import { upstreamFailure, upstreamRefused } from "@/app/api/_lib/failures";
import { upstreamUrl, json } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";

/** Pub/Sub uses a Google-signed identity, never an Arcana cookie or mobile session. */
export async function POST(req: Request) {
  const body = await req.text();
  if (body.length > 100_000) return json({ detail: "Payload too large" }, 413);
  const started = Date.now();
  try {
    const response = await fetch(upstreamUrl("/mobile/billing/rtdn"), {
      method: "POST", cache: "no-store", body,
      headers: { "Content-Type": "application/json", Authorization: req.headers.get("authorization") ?? "" },
    });
    if (response.status >= 500) upstreamRefused("store-notice", "POST", "/mobile/billing/rtdn", response.status);
    return json(await response.json(), response.status);
  } catch (error) {
    // the store sends it again later; the log says why this one was not taken
    upstreamFailure("store-notice", "POST", "/mobile/billing/rtdn", started, error);
    return json({ detail: "Notification could not be processed" }, 502);
  }
}
