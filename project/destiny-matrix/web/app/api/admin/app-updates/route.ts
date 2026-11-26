import { forward } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";
export async function GET(req: Request) { return forward("/admin/app-updates", { source: req, auth: true }); }
