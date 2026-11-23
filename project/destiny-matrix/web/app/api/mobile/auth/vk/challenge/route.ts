import { vkNative } from "@/app/api/_lib/vkAuth";
export const dynamic = "force-dynamic";
export const POST = (req: Request) => vkNative(req, "challenge");
