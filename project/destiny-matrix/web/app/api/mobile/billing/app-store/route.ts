import { upstreamFailure, upstreamRefused } from "@/app/api/_lib/failures";
import { upstreamUrl, json } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";

// App Store Server Notifications v2: Apple signs the body itself, there is no Arcana session or cookie
export async function POST(req: Request) {
  const body = await req.text();
  if (body.length > 200_000) return json({ detail: "Payload too large" }, 413);
  const started = Date.now();
  try {
    const response = await fetch(upstreamUrl("/mobile/billing/app-store"), {
      method: "POST", cache: "no-store", body, headers: { "Content-Type": "application/json" },
    });
    if (response.status >= 500) upstreamRefused("store-notice", "POST", "/mobile/billing/app-store", response.status);
    return json(await response.json(), response.status);
  } catch (error) {
    // the store sends it again later; the log says why this one was not taken
    upstreamFailure("store-notice", "POST", "/mobile/billing/app-store", started, error);
    return json({ detail: "Notification could not be processed" }, 502);
  }
}
