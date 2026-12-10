import { NotificationBell } from "@/components/account/Notifications";
import SessionBadge from "@/components/account/SessionBadge";
import BottomNav from "@/components/ui/BottomNav";
import BuyButton from "@/components/ui/BuyButton";
import HeaderFit from "@/components/ui/HeaderFit";
import { fitHeader } from "@/components/ui/fitHeader";
import HeaderIcon from "@/components/ui/HeaderIcon";
import HeaderNav from "@/components/ui/HeaderNav";
import Logo from "@/components/ui/Logo";
import SiteLink from "@/components/ui/SiteLink";
import { D } from "@/lib/i18n";
import { BIRTH_KEY, SIGNED_KEY } from "@/lib/storage";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "@/lib/i18n/lang";

export default function Header({ locale: requestedLocale, ...localeProps }: ({
  plain?: boolean;
}) & { locale?: Locale }) {
  const L = requestedLocale ?? defaultLocale;
  const { plain } = localeProps;

  return (
    <>
    <header className="site-header">
      {/* client navigation skips inline scripts: the first page marks a known date for the whole visit */}
      <script dangerouslySetInnerHTML={{ __html: `try{var d=document.documentElement;if(localStorage.getItem("${SIGNED_KEY}"))d.setAttribute("data-signed","");if(localStorage.getItem("${BIRTH_KEY}")||sessionStorage.getItem("${BIRTH_KEY}"))d.setAttribute("data-birth","")}catch(e){/*quiet:  quiet: storage is optional for the header */}` }} />
      <a className="skip" href="#content">
        {D.nav.skip[L]}
      </a>
      <div className="wrap hrow" suppressHydrationWarning>
        <SiteLink plain={plain} className="logo" href="/" aria-label={D.nav.homeAria[L]}>
          <Logo locale={L} height={54} />
          <Logo locale={L} compact height={38} />
        </SiteLink>
        <HeaderNav plain={plain} />
        <span className="hspacer">
          {!plain && <NotificationBell />}
          <SessionBadge locale={L} plain={plain} email={false} />
        </span>
        {/* Кабинет стоит рядом с «Выйти», а не в общем меню: это личные страницы, и вместе с
            почтой и выходом они читаются как один блок. */}
        <SiteLink plain={plain} className="btn ghost sm hcab" data-testid="nav-account" href="/account"
          data-tip={D.nav.account[L]}>
          <HeaderIcon name="account" /><span className="lbl">{D.nav.account[L]}</span>
        </SiteLink>
        {/* Цену в кнопку не пишем: тарифов два, и цена выбирается на странице оплаты. */}
        <BuyButton locale={L} plain={plain} />
        <HeaderFit />
      </div>
      <script dangerouslySetInnerHTML={{ __html: `(${fitHeader.toString()})(document.currentScript.previousElementSibling)` }} />
    </header>
    <BottomNav plain={plain} />
    </>
  );
}
