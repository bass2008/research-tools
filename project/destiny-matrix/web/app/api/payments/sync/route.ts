import { D } from "@/lib/i18n";
import { requestLocale } from "@/lib/i18n/request";
import { forward, jsonError, readJson } from "../../_lib/upstream";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const L = await requestLocale(req);
  const body = await readJson(req);
  const orderId = String(body.order_id ?? "");
  // a bank order, or an order paid through Google Play (api/app/store_billing.py, 48 hex)
  if (!/^(arcana-\d+(-[0-9a-f]{4,16})?|[0-9a-f]{48})$/.test(orderId)) {
    return jsonError(D.bffErrors.badOrder, L, 400);
  }
  return forward("/payments/sync", { source: req, method: "POST", body: { order_id: orderId }, auth: true });
}
