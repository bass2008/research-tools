import Link from "@/components/ui/LocalizedLink";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";

export function PayTerms({ locale: L, className = "hint", testId }: { locale: Locale; className?: string; testId?: string }) {
  return <p className={className} style={className === "hint" ? { textAlign: "left" } : undefined} data-testid={testId}>
    {D.payForm.termsByPaying[L]}{" "}<Link href="/terms" target="_blank" rel="noopener">{D.payForm.consentTerms[L]}</Link>,{" "}
    <Link href="/refund" target="_blank" rel="noopener">{D.payForm.consentRefund[L]}</Link>{" "}{D.payForm.consentAnd[L]}{" "}
    <Link href="/privacy" target="_blank" rel="noopener">{D.payForm.policyAcc[L]}</Link>.
  </p>;
}
