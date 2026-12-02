"use client";

import { useSyncExternalStore } from "react";
import { useLocale } from "@/components/ui/LocaleProvider";
import { appStoreOf } from "@/lib/inApp";
import { rub } from "@/lib/individualMoney";

const still = () => () => undefined;

// The price before a discount, crossed after the one to pay: every price of the site draws it here,
// so it is never missing, faint or on the other side
export default function Strike({ now, was, testid }: { now: number; was: number | null | undefined; testid?: string }) {
  const L = useLocale();
  // a store build's window shows the store's prices: a crossed rouble price beside them compares nothing
  const store = useSyncExternalStore(still, () => appStoreOf(navigator.userAgent), () => null);
  return !store && was && was > now ? <s className="was" data-testid={testid}>{rub(was, L)}</s> : null;
}
