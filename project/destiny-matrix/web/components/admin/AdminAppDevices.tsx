"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, type AdminAppDeviceGroup } from "@/lib/api";
import { Pagination } from "@/components/account/Notifications";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";
import { appVersionLabel } from "@/lib/appVersion";
import { InstallList } from "./UserVisits";

const SIZE = 50;

// docs/mobile-builds.md: what the app says it is; older builds say nothing
const BUILDS: Record<string, string> = { dev: "дев", "rustore-prerelease": "RuStore пре-релиз", "rustore-release": "RuStore релиз",
  "google-prerelease": "Google Play пре-релиз", "google-release": "Google Play релиз" };

// a row per phone: its newest install's version, account, mark and label; the installs icon lists every install of it
function DeviceRow({ group, tag, onChange }: { group: AdminAppDeviceGroup; tag: boolean; onChange: () => void }) {
  const { t, api, when } = useAdminLocale();
  const device = group.installs[0];
  const [label, setLabel] = useState(device.label);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useAdminMessage();
  const save = async (marked: boolean) => {
    setBusy(true); setError(null);
    try { await api.admin.markAppDevice(device.client_id, marked, label.trim()); onChange(); }
    catch (err) { setError(err instanceof ApiError ? err : "Не удалось сохранить."); }
    finally { setBusy(false); }
  };
  return <tr data-testid={`app-device-${device.client_id}`}>
    <td><div style={{ display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap" }}>
      <code data-testid="app-device-id" title={group.device_id ?? undefined} style={{ display: "inline-block", minWidth: "16ch" }}>
        {group.device_id && group.device_id.length > 16 ? `${group.device_id.slice(0, 8)}…` : group.device_id}</code>
      <InstallList ids={group.installs.map((install) => install.client_id)} testId="app-device-installs" /></div>
      {device.model ? <span className="dim">{device.model}</span> : null}{tag && device.marked ? <> · <strong>{t("помечено")}</strong></> : null}</td>
    <td>{device.account ? <>#{device.account.id}<br />{device.account.email ?? "—"}</> : t("без входа")}</td>
    <td><code>{appVersionLabel(device.runtime_version, device.update)}</code></td>
    <td>{BUILDS[device.build] ? t(BUILDS[device.build]) : device.channel === "test" ? t("дев") : "—"}</td>
    <td>{device.installed_at ? when(device.installed_at) : "—"}</td>
    <td>{when(device.last_seen_at)}</td>
    <td><input value={label} maxLength={100} placeholder={t("подпись")} style={{ width: 190 }}
      onChange={(e) => setLabel(e.target.value)} data-testid="app-device-label" /></td>
    <td><div style={{ display: "flex", gap: 8, alignItems: "center", whiteSpace: "nowrap" }}>{device.marked
      ? <><button type="button" className="btn sm" disabled={busy} onClick={() => void save(true)}>{t("Сохранить")}</button>
        <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void save(false)} data-testid="app-device-unmark">{t("Снять метку")}</button></>
      : <button type="button" className="btn sm" disabled={busy} onClick={() => void save(true)} data-testid="app-device-mark">{t("Пометить")}</button>}</div>
      {error ? <p className="err" role="alert">{error}</p> : null}</td>
  </tr>;
}

function DeviceTable({ items, tag = false, onChange }: { items: AdminAppDeviceGroup[]; tag?: boolean; onChange: () => void }) {
  const { t } = useAdminLocale();
  return <div className="tablewrap"><table className="admtable"><thead><tr><th>{t("Устройство")}</th><th>{t("Аккаунт")}</th>
    <th>{t("Версия")}</th><th>{t("Сборка")}</th><th>{t("Установлено")}</th><th>{t("Последний раз")}</th><th>{t("Подпись")}</th><th /></tr></thead>
    <tbody>{items.map((g) => <DeviceRow key={`${g.device_id ?? ""}:${g.installs[0].client_id}:${g.installs[0].marked}:${g.installs[0].label}`}
      group={g} tag={tag} onChange={onChange} />)}</tbody>
  </table></div>;
}

// marked devices get the updates of the test channel on any build: the first wave before everyone
export default function AdminAppDevices() {
  const { t, api } = useAdminLocale();
  const [marked, setMarked] = useState<AdminAppDeviceGroup[] | null>(null);
  const [all, setAll] = useState<{ items: AdminAppDeviceGroup[]; total: number } | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useAdminMessage();
  const load = useCallback(() => {
    void Promise.all([api.admin.appDevices(true, 1, 200), api.admin.appDevices(null, page, SIZE)]).then(([m, a]) => {
      setMarked(m.items); setAll(a); setError(null);
    }).catch((err) => setError(err instanceof ApiError ? err : "Не удалось загрузить устройства."));
  }, [api, page, setError]);
  useEffect(() => { load(); }, [load]);
  return <><section className="panel section-gap" data-testid="admin-app-devices">
    <h3>{t("Помеченные устройства")}</h3>
    <div className="cap">{t("Получают обновления тестового канала даже на обычной сборке — первая волна до всех. Аккаунт и модель сообщает само приложение.")}</div>
    {error ? <p className="err" role="alert">{error}</p> : null}
    {marked === null ? <p role="status">{t("Загрузка…")}</p> : marked.length === 0 ? <p>{t("Помеченных устройств нет.")}</p>
      : <DeviceTable items={marked} onChange={load} />}
  </section>
  <section className="panel section-gap" data-testid="admin-app-devices-all">
    <h3>{t("Установки приложения")}</h3>
    <div className="cap">{t("Строка — телефон, свежие сверху; значок установок открывает их список (новая при каждой переустановке). В строке — последняя установка: её помечают здесь. Установки из версий приложения без ID устройства — по строке на каждую.")}</div>
    {all === null ? <p role="status">{t("Загрузка…")}</p> : all.items.length === 0 ? <p>{t("Устройства появятся после первой проверки обновлений.")}</p>
      : <DeviceTable items={all.items} tag onChange={load} />}
    {all && all.total > SIZE ? <Pagination page={page} size={SIZE} total={all.total} onChange={setPage} /> : null}
  </section></>;
}
