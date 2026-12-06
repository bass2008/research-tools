"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ApiError, type AdminAppLaunch, type AdminAppVisit, type AdminLogin, type AdminUser, type AdminVisit } from "@/lib/api";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";
import ActionsMenu, { Popover, type MenuAction } from "./ActionsMenu";
import VisitDetails from "./VisitDetails";
import { storeName } from "./stores";
import AdminModal from "./AdminModal";
import ShortEmail from "./ShortEmail";

export type VisitSort = "first" | "last";

export function AppVisitHead({ grouped, device = true, sort, onSort }: {
  grouped: boolean; device?: boolean; sort?: VisitSort; onSort?: (sort: VisitSort) => void;
}) {
  const { t } = useAdminLocale();
  const seen = (key: VisitSort, label: string) => <th aria-sort={onSort && sort === key ? "descending" : undefined}>{onSort
    ? <button type="button" className="th-sort" data-testid={`visit-sort-${key}`} aria-pressed={sort === key} onClick={() => onSort(key)}>
      {t(label)}{sort === key ? " ▼" : ""}</button> : t(label)}</th>;
  // the phone and its installs in one column; a list of one phone's visits shows the install alone
  return <><th>{device ? t("Устройство") : t("Установка")}</th><th>{t("Версия")}</th><th>{t("Страна")}</th><th>{t("Язык")}</th><th>{t("Откуда")}</th>
    {grouped ? <>{seen("first", "Впервые замечен")}{seen("last", "Последний раз")}</> : <th>{t("Начало")}</th>}
    <th>{t("Длительность")}</th><th className="act">{t("Действия")}</th></>;
}

export function visitDuration(seconds: number | null, t: (text: string, ...values: (string | number)[]) => string): string {
  if (seconds === null) return "—";
  const hours = Math.floor(seconds / 3600), minutes = Math.floor((seconds % 3600) / 60), rest = seconds % 60;
  if (hours) return t("{0} ч {1} мин", hours, minutes);
  if (minutes) return t("{0} мин {1} с", minutes, rest);
  return t("{0} с", rest);
}

// the global «svg { max-width: 100% }» let a squeezed cell shrink the icon to nothing
const ICON = { flex: "none", maxWidth: "none" } as const;

const EyeIcon = () => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={ICON}>
  <path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
  <circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>;

export function DeviceId({ id }: { id: string | null }) {
  const { t } = useAdminLocale();
  if (!id) return null;
  return <Popover testId="visit-device" title={t("ID устройства")} label={<EyeIcon />}>
    {() => <code className="popover-line">{id}</code>}
  </Popover>;
}

// a device group's accounts, the longest in the app first; past two — the first, the rest behind the eye
export function Logins({ users }: { users: AdminLogin[] }) {
  const { t } = useAdminLocale();
  const login = (user: AdminLogin) => <>#{user.id}<br /><ShortEmail email={user.email} /></>;
  if (!users.length) return <span className="muted">{t("без входа")}</span>;
  if (users.length <= 2) return <>{users.map((user) => <div key={user.id}>{login(user)}</div>)}</>;
  return <div style={{ display: "flex", gap: 6, alignItems: "center" }}><div>{login(users[0])} …</div>
    <Popover testId="visit-logins" title={t("Логины: {0}", users.length)} label={<EyeIcon />}>
      {() => users.map((user) => <span key={user.id} className="popover-line">#{user.id} {user.email}</span>)}
    </Popover></div>;
}

// a reinstall is a new install: a phone's installs open in a popup from an icon with their count
export function InstallList({ ids, testId = "visit-installs", label }: { ids: string[]; testId?: string; label?: ReactNode }) {
  const { t } = useAdminLocale();
  if (!ids.length) return <>—</>;
  return <Popover testId={testId} title={t("Установки: {0}", ids.length)} label={label ?? <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" style={ICON}><path d="M8 1.5 1.5 5 8 8.5 14.5 5ZM1.5 8 8 11.5 14.5 8M1.5 11 8 14.5 14.5 11"
      fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /></svg>{ids.length}</span>}>
    {() => ids.map((id) => <code key={id} className="popover-line">{id}</code>)}
  </Popover>;
}

// AppMetrica ID and the full install id live in «Сведения»: the table keeps what is read at a glance
export function AppVisitCells({ item, user, actions = [], device = true }: {
  item: AdminAppVisit | AdminAppLaunch; user?: AdminLogin | AdminLogin[] | null; actions?: MenuAction[]; device?: boolean;
}) {
  const { t, when } = useAdminLocale();
  const [details, setDetails] = useState(false);
  const install = "seen_at" in item ? item.install_id ? <code title={item.install_id}>{item.install_id.slice(0, 8)}</code> : "—"
    : <InstallList ids={item.install_ids} />;
  return <>{device ? <td data-testid="app-visit-device"><div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <DeviceId id={item.device_id} />{install}</div>
    {item.model ? <div className="dim">{item.model}</div> : null}</td> : <td>{install}</td>}
    <td>{item.app_version}</td><td>{item.country || "—"}</td>
    <td data-testid="app-visit-locale">{item.locale || "—"}</td><td>{storeName(item.source) ?? t("сборка разработчика")}</td>
    {"seen_at" in item ? <td>{when(item.seen_at)}</td> : <><td>{when(item.first_seen_at)}</td><td>{when(item.last_seen_at)}</td></>}
    <td data-testid="app-visit-duration">{visitDuration(item.duration_seconds, t)}</td>
    <td className="act"><ActionsMenu testId="visit-actions" actions={[{ label: t("Сведения"), testId: "visit-action-details", onSelect: () => setDetails(true) }, ...actions]} />
      {details ? <VisitDetails item={item} user={user} onClose={() => setDetails(false)} /> : null}</td></>;
}

export const appVisitKey = (item: AdminAppVisit | AdminAppLaunch) => "seen_at" in item ? `launch:${item.id}`
  : `${item.device ?? ""}:${item.locale}:${item.source}`;

// «Все» — every launch apart; «По группам» — a row per device and language, the version its latest launch's
export function AppVisitView({ grouped, onChange }: { grouped: boolean; onChange: (grouped: boolean) => void }) {
  const { t } = useAdminLocale();
  return <div role="group" aria-label={t("Вид мобильных визитов")} data-testid="app-visit-view"
    style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0" }}>
    {([[false, "Все"], [true, "По группам"]] as const).map(([value, label]) => <button key={label} type="button"
      className={`btn sm${grouped === value ? "" : " ghost"}`} aria-pressed={grouped === value}
      data-testid={`app-visit-view-${value ? "groups" : "all"}`} onClick={() => onChange(value)}>{t(label)}</button>)}
  </div>;
}

export function AppVisitCaption({ grouped }: { grouped: boolean }) {
  const { t } = useAdminLocale();
  return <div className="cap">{grouped
    ? t("Одна строка — устройство и язык приложения, версия — последнего запуска; его установки (новая при каждой переустановке) — по значку, в «Стране» — все страны запусков по IP. Запуски без входа видны тоже; после входа они переходят к аккаунту. Даты — первый и последний запуск с этим набором, длительность — сумма его визитов.")
    : t("Одна строка — визит: запуск или возврат в приложение после 10 минут вне его. Длительность — время на экране с точностью до 10 секунд. Запуски без входа видны тоже; после входа они переходят к аккаунту.")}</div>;
}

type Visit = { where: "site"; at: string; item: AdminVisit } | { where: "app"; at: string; item: AdminAppLaunch };

// the site's visits and the app's launches in one list, the newest first: a site page in the app's window is the app's
export function mergeVisits(site: AdminVisit[], app: AdminAppLaunch[]): Visit[] {
  return [...site.map((item) => ({ where: "site" as const, at: item.started_at, item })),
    ...app.map((item) => ({ where: "app" as const, at: item.seen_at, item }))].sort((a, b) => b.at.localeCompare(a.at));
}

const host = (origin: string | null) => origin ? origin.replace(/^https?:\/\//, "") : "—";

export default function UserVisits({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const { t, api, when } = useAdminLocale();
  const [items, setItems] = useState<AdminVisit[] | null>(null);
  const [apps, setApps] = useState<AdminAppVisit[]>([]);
  const [launches, setLaunches] = useState<{ items: AdminAppLaunch[]; total: number }>({ items: [], total: 0 });
  const [grouped, setGrouped] = useState(false);
  const [error, setError] = useAdminMessage();
  const [copied, setCopied] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setItems(null);
    setError(null);
    void api.admin.visits(user.id).then((result) => {
      if (active) {
        setItems(result.items); setApps(result.apps ?? []);
        setLaunches({ items: result.launches ?? [], total: result.launches_total ?? 0 });
      }
    }).catch((err) => {
      if (active) setError(err instanceof ApiError ? err : "Не удалось загрузить визиты.");
    });
    return () => { active = false; };
  }, [api, user.id]);

  const copy = async (value: string) => {
    setCopyFailed(false);
    try { await navigator.clipboard.writeText(value); setCopied(value); }
    catch { setCopyFailed(true); }
  };
  const visits = items === null ? [] : mergeVisits(items, launches.items);

  return (
    <AdminModal title={t("Визиты: {0}", user.email)} testId="user-visits-dialog" onClose={onClose}>
        <AppVisitView grouped={grouped} onChange={setGrouped} />
        {grouped ? <AppVisitCaption grouped /> : <p className="cap">{t("Одна строка — визит. На сайте — от первого до последнего пульса страницы, новый визит после 10 минут без него; в приложении — запуск или возврат после 10 минут вне его. Страница сайта, открытая в приложении, — визит приложения. Визиты сайта до 06.12.2026 перенесены без длительности.")}</p>}
        {error ? <p className="err" role="alert">{error}</p> : items === null ? <p role="status">{t("Загрузка…")}</p>
          : grouped ? (apps.length === 0 ? <p>{t("Из приложения не заходил.")}</p>
            : <div className="visits-scroll"><table className="admin-table" data-testid="user-app-visits">
              <thead><tr><AppVisitHead grouped /></tr></thead>
              <tbody>{apps.map((item) => <tr key={appVisitKey(item)}><AppVisitCells item={item} /></tr>)}</tbody>
            </table></div>)
          : visits.length === 0 ? <p>{t("Визитов пока нет.")}</p>
          : <div className="visits-scroll"><table className="admin-table" data-testid="user-visits">
            <thead><tr><th>{t("Где")}</th><th>{t("Начало")}</th><th>{t("Длительность")}</th><th>{t("Страна")}</th><th>{t("Язык")}</th>
              <th>{t("Откуда")}</th><th>{t("Страница или версия")}</th><th>{t("Браузер или устройство")}</th></tr></thead>
            <tbody>{visits.map((visit) => visit.where === "site"
              ? <tr key={`site:${visit.item.id}`} data-testid="visit-site">
                <td>{t("Сайт")}</td><td>{when(visit.item.started_at)}</td>
                <td>{visitDuration(visit.item.duration_seconds, t)}</td>
                <td data-testid="visit-country">{visit.item.country || "—"}</td><td>{visit.item.locale || "—"}</td>
                <td>{host(visit.item.site_origin)}</td><td>{visit.item.entry_path || "—"}</td>
                <td>{visit.item.metrika_client_id ? <><code>{visit.item.metrika_client_id}</code> <button type="button" className="btn ghost sm"
                  aria-label={t("Скопировать ClientID {0}", visit.item.metrika_client_id)} onClick={() => void copy(visit.item.metrika_client_id!)}>
                  {copied === visit.item.metrika_client_id ? t("Скопировано") : t("Копировать")}</button></> : t("без Метрики")}</td>
              </tr>
              : <tr key={`app:${visit.item.id}`} data-testid="visit-app">
                <td>{t("Приложение")}</td><td>{when(visit.item.seen_at)}</td>
                <td>{visitDuration(visit.item.duration_seconds, t)}</td>
                <td data-testid="visit-country">{visit.item.country || "—"}</td><td>{visit.item.locale || "—"}</td>
                <td>{storeName(visit.item.source) ?? t("сборка разработчика")}</td><td>{visit.item.app_version}</td>
                <td><DeviceId id={visit.item.device_id} />{visit.item.model ? <div className="dim">{visit.item.model}</div> : null}</td>
              </tr>)}</tbody>
          </table></div>}
        {!grouped && launches.total > launches.items.length
          ? <p className="cap">{t("Запуски приложения: показаны последние {0} из {1}.", String(launches.items.length), String(launches.total))}</p> : null}
        {copyFailed ? <p role="status">{t("Не удалось скопировать. Выделите ClientID и скопируйте вручную.")}</p> : null}
        <button type="button" className="btn ghost sm" onClick={onClose}>{t("Закрыть")}</button>
    </AdminModal>
  );
}
