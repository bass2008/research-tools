"use client";

import { useEffect, useState } from "react";
import { ApiError, type AdminAppDeviceGroup } from "@/lib/api";
import { Pagination } from "@/components/account/Notifications";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";
import { appVersionLabel } from "@/lib/appVersion";
import { InstallList } from "./UserVisits";
import { buildLabel } from "./stores";
import ShortEmail from "./ShortEmail";

const SIZE = 50;

// docs/mobile-builds.md: what the app says it is; older builds say nothing, a dev one is told by its channel
export function buildText(build: string, channel: string, t: (text: string) => string): string {
  const label = buildLabel(build);
  return label ? t(label) : channel === "test" ? t("дев") : "—";
}

// a row per phone: its newest install's version and account; the installs icon lists every install of it
export function DeviceRow({ group }: { group: AdminAppDeviceGroup }) {
  const { t, when } = useAdminLocale();
  const device = group.installs[0];
  return <tr data-testid={`app-device-${device.client_id}`}>
    <td><div style={{ display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap" }}>
      <code data-testid="app-device-id" title={group.device_id ?? undefined} style={{ display: "inline-block", minWidth: "16ch" }}>
        {group.device_id && group.device_id.length > 16 ? `${group.device_id.slice(0, 8)}…` : group.device_id}</code>
      <InstallList ids={group.installs.map((install) => install.client_id)} testId="app-device-installs" /></div>
      {device.model ? <span className="dim">{device.model}</span> : null}</td>
    <td>{device.account ? <>#{device.account.id}<br /><ShortEmail email={device.account.email} /></> : t("без входа")}</td>
    <td><code>{appVersionLabel(device.runtime_version, device.update)}</code></td>
    <td>{buildText(device.build, device.channel, t)}</td>
    <td>{device.installed_at ? when(device.installed_at) : "—"}</td>
    <td>{when(device.last_seen_at)}</td>
  </tr>;
}

export default function AdminAppDevices() {
  const { t, api } = useAdminLocale();
  const [all, setAll] = useState<{ items: AdminAppDeviceGroup[]; total: number } | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useAdminMessage();
  useEffect(() => {
    void api.admin.appDevices(page, SIZE).then((result) => { setAll(result); setError(null); })
      .catch((err) => setError(err instanceof ApiError ? err : "Не удалось загрузить устройства."));
  }, [api, page, setError]);
  return <section className="panel section-gap" data-testid="admin-app-devices-all">
    <h3>{t("Установки приложения")}</h3>
    <div className="cap">{t("Строка — телефон, свежие сверху; значок установок открывает их список (новая при каждой переустановке). Аккаунт и модель сообщает само приложение. Установки из версий приложения без ID устройства — по строке на каждую.")}</div>
    {error ? <p className="err" role="alert">{error}</p> : null}
    {all === null ? (error ? null : <p role="status">{t("Загрузка…")}</p>)
      : all.items.length === 0 ? <p>{t("Устройства появятся после первой проверки обновлений.")}</p>
      : <div className="tablewrap"><table className="admtable"><thead><tr><th>{t("Устройство")}</th><th>{t("Аккаунт")}</th>
        <th>{t("Версия")}</th><th>{t("Сборка")}</th><th>{t("Установлено")}</th><th>{t("Последний раз")}</th></tr></thead>
        <tbody>{all.items.map((g) => <DeviceRow key={`${g.device_id ?? ""}:${g.installs[0].client_id}`} group={g} />)}</tbody>
      </table></div>}
    {all && all.total > SIZE ? <Pagination page={page} size={SIZE} total={all.total} onChange={setPage} /> : null}
  </section>;
}
