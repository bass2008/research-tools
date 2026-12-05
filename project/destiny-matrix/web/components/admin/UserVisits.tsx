"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ApiError, type AdminAppLaunch, type AdminAppVisit, type AdminUser, type AdminVisit } from "@/lib/api";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";
import ActionsMenu, { Popover, type MenuAction } from "./ActionsMenu";
import VisitDetails from "./VisitDetails";

const SOURCES: Record<string, string> = { rustore: "RuStore", google: "Google Play", apple: "App Store" };

export function AppVisitHead({ grouped, device = true }: { grouped: boolean; device?: boolean }) {
  const { t } = useAdminLocale();
  return <>{device ? <th>{t("Устройство")}</th> : null}<th>{t("Установка")}</th><th>{t("Версия")}</th><th>{t("Страна")}</th><th>{t("Язык")}</th><th>{t("Откуда")}</th>
    {grouped ? <><th>{t("Впервые замечен")}</th><th>{t("Последний раз")}</th></> : <th>{t("Начало")}</th>}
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

type Login = { id: number; email: string };

// a device group's accounts, the longest in the app first; past two — the first, the rest behind the eye
export function Logins({ users }: { users: Login[] }) {
  const { t } = useAdminLocale();
  const login = (user: Login) => <>#{user.id}<br />{user.email}</>;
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
  item: AdminAppVisit | AdminAppLaunch; user?: Login | Login[] | null; actions?: MenuAction[]; device?: boolean;
}) {
  const { t, when } = useAdminLocale();
  const [details, setDetails] = useState(false);
  return <>{device ? <td data-testid="app-visit-device"><DeviceId id={item.device_id} />
    {item.model ? <div className="dim">{item.model}</div> : null}</td> : null}
    <td>{"seen_at" in item ? item.install_id ? <code title={item.install_id}>{item.install_id.slice(0, 8)}</code> : "—"
      : <InstallList ids={item.install_ids} />}</td>
    <td>{item.app_version}</td><td>{item.country || "—"}</td>
    <td data-testid="app-visit-locale">{item.locale || "—"}</td><td>{SOURCES[item.source] ?? t("сборка разработчика")}</td>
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

export default function UserVisits({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const { t, api, when } = useAdminLocale();
  const [items, setItems] = useState<AdminVisit[] | null>(null);
  const [apps, setApps] = useState<AdminAppVisit[]>([]);
  const [launches, setLaunches] = useState<{ items: AdminAppLaunch[]; total: number }>({ items: [], total: 0 });
  const [grouped, setGrouped] = useState(false);
  const [error, setError] = useAdminMessage();
  const [copied, setCopied] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();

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

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab") return;
      const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>("button");
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const copy = async (value: string) => {
    setCopyFailed(false);
    try { await navigator.clipboard.writeText(value); setCopied(value); }
    catch { setCopyFailed(true); }
  };

  return createPortal(
    <div className="modal-back" onMouseDown={() => onClose()}>
      <div className="modal visits-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}
        tabIndex={-1} ref={dialog} data-testid="user-visits-dialog" onMouseDown={(event) => event.stopPropagation()}>
        <h4 id={titleId}>{t("Визиты: {0}", user.email)}</h4>
        <p className="cap">{t("Одна строка — ClientID браузера и страна по IP. Даты показывают первое и последнее обнаружение на сайте, а не отдельные визиты Метрики.")}</p>
        {error ? <p className="err" role="alert">{error}</p> : items === null ? <p role="status">{t("Загрузка…")}</p>
          : items.length === 0 ? <p>{t("Визитов пока нет. Они появятся после посещения с авторизацией.")}</p>
          : <div className="visits-scroll"><table className="admin-table">
            <thead><tr><th>ClientID</th><th>{t("Страна")}</th><th>{t("Счётчик")}</th><th>{t("Сайт")}</th>
              <th>{t("Впервые замечен")}</th><th>{t("Последний раз")}</th></tr></thead>
            <tbody>{items.map((item) => <tr key={`${item.counter_id}:${item.client_id}:${item.country}`}>
              <td>{item.client_id ? <><code>{item.client_id}</code> <button type="button" className="btn ghost sm"
                aria-label={t("Скопировать ClientID {0}", item.client_id)} onClick={() => void copy(item.client_id!)}>
                {copied === item.client_id ? t("Скопировано") : t("Копировать")}</button></> : t("без Метрики")}</td>
              <td data-testid="visit-country">{item.country || "—"}</td>
              <td>{item.counter_id || "—"}</td><td>{item.site_origin}</td>
              <td>{when(item.first_seen_at)}</td><td>{when(item.last_seen_at)}</td>
            </tr>)}</tbody>
          </table></div>}
        {items !== null && !error ? <>
          <h4>{t("Мобильные визиты")}</h4>
          <AppVisitView grouped={grouped} onChange={setGrouped} />
          <AppVisitCaption grouped={grouped} />
          {(grouped ? apps : launches.items).length === 0 ? <p>{t("Из приложения не заходил.")}</p>
            : <div className="visits-scroll"><table className="admin-table" data-testid="user-app-visits">
              <thead><tr><AppVisitHead grouped={grouped} /></tr></thead>
              <tbody>{(grouped ? apps : launches.items).map((item) => <tr key={appVisitKey(item)}>
                <AppVisitCells item={item} /></tr>)}</tbody>
            </table></div>}
          {!grouped && launches.total > launches.items.length
            ? <p className="cap">{t("Показаны последние {0} из {1}.", String(launches.items.length), String(launches.total))}</p> : null}
        </> : null}
        {copyFailed ? <p role="status">{t("Не удалось скопировать. Выделите ClientID и скопируйте вручную.")}</p> : null}
        <button type="button" className="btn ghost sm" onClick={onClose}>{t("Закрыть")}</button>
      </div>
    </div>, document.body,
  );
}
