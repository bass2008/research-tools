import { forward } from "@/app/api/_lib/upstream";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await ctx.params;
  return forward(`/individual-readings/public/${encodeURIComponent(publicId)}/pdf`, { source: req, method: "POST", body: {}, optionalAuth: true });
}
