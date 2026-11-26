import { accountMutation } from "@/app/api/_lib/accountMutation";
export const dynamic = "force-dynamic";
export async function PUT(req: Request, ctx: { params: Promise<{ store: string }> }) {
  const { store } = await ctx.params;
  if (store !== "rustore" && store !== "google") return new Response(null, { status: 404 });
  return accountMutation(req, `/admin/app-versions/${store}`, true, false, "PUT");
}
