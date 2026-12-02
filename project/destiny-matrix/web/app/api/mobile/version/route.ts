import { forward } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const store = new URL(req.url).searchParams.get("store");
  return forward(`/mobile/version?store=${store === "google" || store === "apple" ? store : "rustore"}`, { source: req });
}
