import { forward } from "@/app/api/_lib/upstream";
export const dynamic = "force-dynamic";
export async function POST(req: Request, ctx: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await ctx.params;
  const response = await forward(`/individual-readings/public/${encodeURIComponent(publicId)}/open`, {
    optionalAuth: true, source: req, method: "POST", body: {},
  });
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return response;
}
