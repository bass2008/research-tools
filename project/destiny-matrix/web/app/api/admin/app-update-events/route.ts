import { forward } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams, out = new URLSearchParams();
  const kind = params.get("kind"), page = params.get("page"), size = params.get("page_size");
  if (kind === "applied" || kind === "failed" || kind === "embedded") out.set("kind", kind);
  if (page && /^\d{1,6}$/.test(page)) out.set("page", page);
  if (size && /^\d{1,3}$/.test(size)) out.set("page_size", size);
  return forward(`/admin/app-update-events${out.size ? `?${out}` : ""}`, { source: req, auth: true });
}
