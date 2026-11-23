import { vkNative } from "@/app/api/_lib/vkAuth";
export const dynamic = "force-dynamic";
export const GET = (req: Request) => vkNative(req, "config");
