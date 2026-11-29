import { forward } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const page = searchParams.get("page") ?? "1", size = searchParams.get("page_size") ?? "50";
  const grouped = searchParams.get("grouped") === "false" ? "false" : "true";
  if (!/^\d{1,6}$/.test(page) || !/^\d{1,3}$/.test(size)) return forward("/admin/app-visits", { source: req, auth: true });
  return forward(`/admin/app-visits?page=${page}&page_size=${size}&grouped=${grouped}`, { source: req, auth: true });
}
