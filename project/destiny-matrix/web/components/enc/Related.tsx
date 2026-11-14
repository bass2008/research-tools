import { D } from "@/lib/i18n";
import { relatedPanel, type LinkPanel } from "@/lib/encyclopediaPanels";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "@/lib/i18n/lang";
import Link from "@/components/ui/LocalizedLink";

export function Panel({ panel, level = 3 }: { panel: LinkPanel | null; level?: 2 | 3 }) {
  if (!panel || !panel.links.length) return null;
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className="panel section-gap">
      <Heading>{panel.title}</Heading>
      {panel.hint !== undefined && <div className="cap">{panel.hint}</div>}
      <div className="taglist">
        {panel.links.map((l) => (
          <Link key={l.href} href={l.href}>
            {l.title}
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function Related({ locale: requestedLocale, ...localeProps }: ({
  path: string;
  refs: string[];
  /** адреса, которые страница уже показала отдельным блоком: иначе ссылка печатается дважды */
  skip?: string[];
  title?: string;
  hint?: string;
}) & { locale?: Locale }) {
  const L = requestedLocale ?? defaultLocale;
  const { path, refs, skip, title = D.octagram.relatedTitle[L], hint = D.octagram.relatedHint[L] } = localeProps;
  return <Panel panel={relatedPanel(L, path, refs, { skip, title, hint })} />;
}
