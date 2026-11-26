import { accountMutation } from "@/app/api/_lib/accountMutation";
export const dynamic = "force-dynamic";
export async function POST(req: Request, ctx: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id) || (action !== "promote" && action !== "rollback")) return new Response(null, { status: 404 });
  return accountMutation(req, `/admin/app-updates/${id}/${action}`);
}
