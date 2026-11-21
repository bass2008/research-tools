import { forward } from "@/app/api/_lib/upstream";

export const dynamic = "force-dynamic";

// the order form while it is being filled: only the shape of the order goes on, the server counts the amount
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({})) as { persons?: unknown; readings?: unknown };
  const persons = (Array.isArray(body.persons) ? body.persons as Record<string, unknown>[] : []).slice(0, 60)
    .map((p) => ({ ...(/^\d{4}-\d{2}-\d{2}$/.test(String(p?.birth ?? "")) ? { birth: String(p.birth) } : {}), sex: p?.sex === "m" ? "m" : "f" }));
  const kinds = ["personal", "pair", "year"];
  const readings = (Array.isArray(body.readings) ? body.readings as Record<string, unknown>[] : []).slice(0, 30)
    .filter((r) => kinds.includes(String(r?.kind)))
    .map((r) => ({ kind: String(r.kind), who: (Array.isArray(r.who) ? r.who : []).slice(0, 2).map((i) => Math.trunc(Number(i))) }));
  return forward("/individual-orders/quote", { source: req, method: "POST", optionalAuth: true, body: { persons, readings } });
}
