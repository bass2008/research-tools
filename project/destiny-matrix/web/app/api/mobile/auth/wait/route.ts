import { nativeLetterWait } from "@/app/api/_lib/letterWait";
export const dynamic = "force-dynamic";
export const POST = (req: Request) => nativeLetterWait(req);
