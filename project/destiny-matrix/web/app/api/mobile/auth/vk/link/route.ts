import { vkNative } from "@/app/api/_lib/vkAuth";
export const dynamic = "force-dynamic";
export const POST = (req: Request) => vkNative(req, "attach");
export const DELETE = (req: Request) => vkNative(req, "detach");
