import { vkUnlink } from "@/app/api/_lib/vkAuth";
export const dynamic = "force-dynamic";
export const DELETE = (req: Request) => vkUnlink(req);
