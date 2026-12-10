"use client";

import { useState } from "react";
import { ApiError, forLocale as apiForLocale } from "@/lib/api";
import { forLocale } from "@/lib/adminLocale";
import { forLocale as matrixForLocale } from "@/lib/matrix";
import { forLocale as tariffForLocale } from "@/lib/tariffs";
import { forLocale as targetForLocale } from "@/lib/paytarget";
import { paymentAmount } from "@/lib/paymentAmount";
import { useLocale } from "@/components/ui/LocaleProvider";

export function useAdminLocale() {
  const L = useLocale();
  const money = tariffForLocale(L).money;
  return { L, ...forLocale(L), api: apiForLocale(L).api,
    money, price: (p: { amount: number; currency?: string }) => paymentAmount(p.amount, p.currency, money, L),
    paymentTargetLabel: targetForLocale(L).paymentTargetLabel,
    ...matrixForLocale(L) };
}

/** Keep the error itself so a language change can re-render it without replaying an action. */
export function useAdminMessage() {
  const L = useLocale();
  const [message, setMessage] = useState<ApiError | string | null>(null);
  const text = message instanceof ApiError ? message.messageFor(L)
    : message === null ? null : forLocale(L).t(message);
  return [text, setMessage] as const;
}
