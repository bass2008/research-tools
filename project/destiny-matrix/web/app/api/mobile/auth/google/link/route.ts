import { googleNativeLink } from "@/app/api/_lib/googleAuth";
export const dynamic = "force-dynamic";
export const POST = (req: Request) => googleNativeLink(req, "link");
export const DELETE = (req: Request) => googleNativeLink(req, "unlink");
