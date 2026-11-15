import { forward, readJson } from "../../../_lib/upstream";

export const dynamic = "force-dynamic";

// The link from the registration email: the account is created here and the session cookie set.
export async function POST(req: Request) {
  const body = await readJson(req);
  return forward("/auth/register/confirm", { method: "POST", body: { token: String(body.token ?? "") }, capture: true, source: req });
}
