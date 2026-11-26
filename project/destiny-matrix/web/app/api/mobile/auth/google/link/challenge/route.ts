import { googleNativeLink } from "@/app/api/_lib/googleAuth";
export const dynamic = "force-dynamic";
export const POST = (req: Request) => googleNativeLink(req, "challenge");
