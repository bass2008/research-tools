import { forward } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const page = searchParams.get("page") ?? "1", size = searchParams.get("page_size") ?? "50";
  const grouped = searchParams.get("grouped") === "false" ? "false" : "true";
  const device = searchParams.get("device");
  const sort = searchParams.get("sort") === "last" ? "&sort=last" : "";
  if (!/^\d{1,6}$/.test(page) || !/^\d{1,3}$/.test(size) || (device !== null && !/^[0-9A-Za-z-]{1,64}$/.test(device)))
    return forward("/admin/app-visits", { source: req, auth: true });
  return forward(`/admin/app-visits?page=${page}&page_size=${size}&grouped=${grouped}${device ? `&device=${device}` : ""}${sort}`,
    { source: req, auth: true });
}
