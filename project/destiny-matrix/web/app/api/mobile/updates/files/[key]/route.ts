import { rawForward } from "@/app/api/_lib/rawUpstream";
export const dynamic = "force-dynamic";
// stands keep update files themselves; on prod the manifest points straight at the bucket
export async function GET(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  if (!/^[0-9a-f]{32}$/.test(key)) return new Response(null, { status: 404 });
  return rawForward(req, `/mobile/updates/files/${key}`, [], ["content-type", "cache-control"]);
}
