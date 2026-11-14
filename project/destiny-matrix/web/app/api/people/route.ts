import { accountMutation } from "@/app/api/_lib/accountMutation";
import { forward } from "@/app/api/_lib/upstream";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => forward("/people", { source: req, auth: true });

export const PUT = (req: Request) => accountMutation(req, "/people", true, false, "PUT");
