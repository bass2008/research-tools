"use client";

import type { ReactNode } from "react";
import type { AdminAppLaunch, AdminAppVisit, AdminLogin } from "@/lib/api";
import { useAdminLocale } from "./useAdminLocale";
import { visitDuration } from "./UserVisits";
import { storeName } from "./stores";
import AdminModal from "./AdminModal";

type Translate = (text: string, ...values: (string | number)[]) => string;

export function visitDetailRows(item: AdminAppVisit | AdminAppLaunch, user: AdminLogin | AdminLogin[] | null | undefined,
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
    [t("Откуда"), storeName(item.source) ?? t("сборка разработчика")],
    ...("seen_at" in item
      ? [[t("Начало"), when(item.seen_at)] as [string, ReactNode]]
      : [[t("Впервые замечен"), when(item.first_seen_at)], [t("Последний раз"), when(item.last_seen_at)]] as [string, ReactNode][]),
    [t("Длительность"), visitDuration(item.duration_seconds, t)],
  ];
}

function logins(user: AdminLogin | AdminLogin[] | null, t: Translate): ReactNode {
  const all = Array.isArray(user) ? user : user ? [user] : [];
  if (!all.length) return t("без входа");
  return <>{all.map((login) => <div key={login.id}>#{login.id} {login.email}</div>)}</>;
}

/** «Сведения» of an app visit: every field, the ones the table leaves out included. */
export default function VisitDetails({ item, user, onClose }: {
  item: AdminAppVisit | AdminAppLaunch;
  user?: AdminLogin | AdminLogin[] | null;
  onClose: () => void;
}) {
  const { t, when } = useAdminLocale();

  const rows = visitDetailRows(item, user, t, when);

  return (
    <AdminModal title={t("Сведения о визите")} testId="visit-details-dialog" onClose={onClose}>
      <div className="visits-scroll"><table className="admin-table details-table"><tbody>
        {rows.map(([label, value]) => <tr key={label}><td>{label}</td><td>{value}</td></tr>)}
      </tbody></table></div>
      <button type="button" className="btn ghost sm" onClick={onClose}>{t("Закрыть")}</button>
    </AdminModal>
  );
}
