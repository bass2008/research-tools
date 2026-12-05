"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { AdminAppLaunch, AdminAppVisit } from "@/lib/api";
import { useAdminLocale } from "./useAdminLocale";
import { visitDuration } from "./UserVisits";

const SOURCES: Record<string, string> = { rustore: "RuStore", google: "Google Play", apple: "App Store" };

type Translate = (text: string, ...values: (string | number)[]) => string;

type Login = { id: number; email: string };

export function visitDetailRows(item: AdminAppVisit | AdminAppLaunch, user: Login | Login[] | null | undefined,
  t: Translate, when: (iso: string) => string): [string, ReactNode][] {
  const code = (value: string | null) => value ? <code>{value}</code> : "—";
  const codes = (values: string[]) => values.length ? <>{values.map((value) => <div key={value}><code>{value}</code></div>)}</> : "—";
  const launch = "seen_at" in item;
  return [
    ...(user !== undefined ? [[t("Логин"), logins(user, t)] as [string, ReactNode]] : []),
    [t("Устройство"), code(item.device_id)],
    [t("Модель"), item.model || "—"],
    launch ? [t("Установка"), code(item.install_id)] : [t("Установки"), codes(item.install_ids)],
    [t("Версия"), item.app_version],
    ["AppMetrica ID", launch ? code(item.appmetrica_id) : codes(item.appmetrica_ids)],
    [t("Страна"), item.country || "—"],
    [t("Язык"), item.locale || "—"],
    [t("Откуда"), SOURCES[item.source] ?? t("сборка разработчика")],
    ...("seen_at" in item
      ? [[t("Начало"), when(item.seen_at)] as [string, ReactNode]]
      : [[t("Впервые замечен"), when(item.first_seen_at)], [t("Последний раз"), when(item.last_seen_at)]] as [string, ReactNode][]),
    [t("Длительность"), visitDuration(item.duration_seconds, t)],
  ];
}

function logins(user: Login | Login[] | null, t: Translate): ReactNode {
  const all = Array.isArray(user) ? user : user ? [user] : [];
  if (!all.length) return t("без входа");
  return <>{all.map((login) => <div key={login.id}>#{login.id} {login.email}</div>)}</>;
}

/** «Сведения» of an app visit: every field, the ones the table leaves out included. */
export default function VisitDetails({ item, user, onClose }: {
  item: AdminAppVisit | AdminAppLaunch;
  user?: Login | Login[] | null;
  onClose: () => void;
}) {
  const { t, when } = useAdminLocale();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    // opened over the visits dialog: Escape closes this one only
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); close.current(); } };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const rows = visitDetailRows(item, user, t, when);

  return createPortal(
    <div className="modal-back" onMouseDown={(event) => { event.stopPropagation(); onClose(); }}>
      <div className="modal visits-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}
        tabIndex={-1} ref={dialog} data-testid="visit-details-dialog" onMouseDown={(event) => event.stopPropagation()}>
        <h4 id={titleId}>{t("Сведения о визите")}</h4>
        <div className="visits-scroll"><table className="admin-table details-table"><tbody>
          {rows.map(([label, value]) => <tr key={label}><td>{label}</td><td>{value}</td></tr>)}
        </tbody></table></div>
        <button type="button" className="btn ghost sm" onClick={onClose}>{t("Закрыть")}</button>
      </div>
    </div>, document.body,
  );
}
