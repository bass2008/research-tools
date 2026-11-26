import { googleCallback } from "@/app/api/_lib/googleAuth";
export const dynamic = "force-dynamic";
export const GET = (req: Request) => googleCallback(req);
export const POST = (req: Request) => googleCallback(req);
