import { forward } from "@/app/api/_lib/upstream";
import { appStoreOf } from "@/lib/inApp";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => {
  const store = appStoreOf(req.headers.get("user-agent") ?? "");
  return forward(`/individual-orders/terms${store ? `?store=${store}` : ""}`, { source: req, optionalAuth: true });
};
