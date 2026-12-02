import { upstreamUrl, json } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";

// App Store Server Notifications v2: Apple signs the body itself, there is no Arcana session or cookie
export async function POST(req: Request) {
  const body = await req.text();
  if (body.length > 200_000) return json({ detail: "Payload too large" }, 413);
  try {
    const response = await fetch(upstreamUrl("/mobile/billing/app-store"), {
      method: "POST", cache: "no-store", body, headers: { "Content-Type": "application/json" },
    });
    return json(await response.json(), response.status);
  } catch {
    return json({ detail: "Notification could not be processed" }, 502);
  }
}
