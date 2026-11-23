import Link from "@/components/ui/LocalizedLink";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";

export function AcceptNote({ locale: L, testId }: { locale: Locale; testId?: string }) {
  return <p className="hint" data-testid={testId}>
    {D.auth.acceptHead[L]}{" "}<Link href="/terms" target="_blank" rel="noopener">{D.auth.acceptTerms[L]}</Link>{" "}
    {D.auth.acceptAnd[L]}{" "}<Link href="/privacy" target="_blank" rel="noopener">{D.auth.acceptPolicy[L]}</Link>.
  </p>;
}
