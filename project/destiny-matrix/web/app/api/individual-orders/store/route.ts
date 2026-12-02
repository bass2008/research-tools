import { individualOrder } from "../../_lib/routes";
import { appStoreOf } from "@/lib/inApp";

export const dynamic = "force-dynamic";

export const POST = (req: Request) =>
  individualOrder(req, `/individual-orders/store?store=${appStoreOf(req.headers.get("user-agent") ?? "") ?? "google_play"}`);
