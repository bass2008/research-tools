import { letterWait } from "@/app/api/_lib/letterWait";
export const dynamic = "force-dynamic";
export const POST = (req: Request) => letterWait(req);
