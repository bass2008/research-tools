import { rawForward } from "@/app/api/_lib/rawUpstream";
export const dynamic = "force-dynamic";
// an update's file: a bsdiff patch (226) from the JS the app runs, a stand's own file, or the way to the bucket on prod
const ASK = ["a-im", "expo-current-update-id", "expo-requested-update-id", "expo-embedded-update-id"];
const ANSWER = ["content-type", "cache-control", "im", "expo-base-update-id", "location"];
export async function GET(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  if (!/^[0-9a-f]{32}$/.test(key)) return new Response(null, { status: 404 });
  return rawForward(req, `/mobile/updates/files/${key}`, ASK, ANSWER);
}
