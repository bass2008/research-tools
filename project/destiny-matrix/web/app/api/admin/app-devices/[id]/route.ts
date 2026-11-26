import { accountMutation } from "@/app/api/_lib/accountMutation";
export const dynamic = "force-dynamic";
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9A-Za-z-]{1,64}$/.test(id)) return new Response(null, { status: 404 });
  return accountMutation(req, `/admin/app-devices/${id}`);
}
