import { vkPending } from "@/app/api/_lib/vkAuth";
export const dynamic = "force-dynamic";
export const GET = (req: Request) => vkPending(req);
