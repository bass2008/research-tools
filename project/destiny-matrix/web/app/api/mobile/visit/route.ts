import { accountMutation } from "@/app/api/_lib/accountMutation";
export const dynamic = "force-dynamic";
// the app's twin of /api/auth/metrika-client: its version, AppMetrica and Firebase ids; the country is the API's
export async function POST(req: Request) { return accountMutation(req, "/mobile/visit", true); }
