"use client";

import { useLocale } from "@/components/ui/LocaleProvider";
import { rub } from "@/lib/individualMoney";

// The price before a discount, crossed after the one to pay: every price of the site draws it here,
// so it is never missing, faint or on the other side
export default function Strike({ now, was, testid }: { now: number; was: number | null | undefined; testid?: string }) {
  const L = useLocale();
  return was && was > now ? <s className="was" data-testid={testid}>{rub(was, L)}</s> : null;
}
