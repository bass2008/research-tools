"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, type AdminAppUpdate, type AdminStoreVersion } from "@/lib/api";
import AdminAppDevices from "./AdminAppDevices";
import AdminAppUpdateLog from "./AdminAppUpdateLog";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";
import { appFileSize, appVersionLabel } from "@/lib/appVersion";

const STORES: Record<string, string> = { rustore: "RuStore", google: "Google Play", apple: "App Store" };

function StoreVersionRow({ row, onSaved }: { row: AdminStoreVersion; onSaved: () => void }) {
  const { t, api } = useAdminLocale();
  const [form, setForm] = useState({ min_version: row.min_version, latest_version: row.latest_version, url: row.url });
  const [error, setError] = useAdminMessage();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError(null);
    try { await api.admin.setStoreVersion(row.store, form); onSaved(); }
    catch (err) { setError(err instanceof ApiError ? err : "Не удалось сохранить."); }
    finally { setBusy(false); }
  };
  const field = (key: keyof typeof form, label: string, width: number) => <label>{label}{" "}
    <input value={form[key]} style={{ width }} data-testid={`store-${row.store}-${key}`}
      onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>;
  return <tr data-testid={`store-version-${row.store}`}>
    <td>{STORES[row.store]}</td>
    <td>{field("min_version", "", 80)}</td><td>{field("latest_version", "", 80)}</td><td>{field("url", "", 320)}</td>
    <td><button type="button" className="btn sm" disabled={busy} onClick={() => void save()}
      data-testid={`store-${row.store}-save`}>{t("Сохранить")}</button>{error ? <p className="err" role="alert">{error}</p> : null}</td>
  </tr>;
}

// «Версии и обновления» of docs/mobile-requirements.md: store versions the app checks, JS updates it downloads
export default function AdminAppReleases() {
  const { L, t, api, when } = useAdminLocale();
  const [versions, setVersions] = useState<AdminStoreVersion[] | null>(null);
  const [updates, setUpdates] = useState<AdminAppUpdate[] | null>(null);
  const [error, setError] = useAdminMessage();
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    void Promise.all([api.admin.storeVersions(), api.admin.appUpdates()]).then(([v, u]) => {
      setVersions(v.items); setUpdates(u.items); setError(null);
    }).catch((err) => setError(err instanceof ApiError ? err : "Не удалось загрузить обновления."));
  }, [api, setError]);
  useEffect(() => { load(); }, [load]);
  const act = async (update: AdminAppUpdate, action: "promote" | "rollback") => {
    const name = appVersionLabel(update.runtime_version, update.number);
    if (action === "rollback" && !window.confirm(t("Откатить {0}? Приложения вернутся к предыдущему обновлению.", name))) return;
    setBusy(update.id);
    try { await api.admin.appUpdateAction(update.id, action); load(); }
    catch (err) { setError(err instanceof ApiError ? err : "Не удалось выполнить."); }
    finally { setBusy(null); }
  };
  return <>
    <section className="panel section-gap" data-testid="admin-store-versions">
      <h3>{t("Версии в магазинах")}</h3>
      <div className="cap">{t("Ниже обязательной приложение не пускает дальше экрана «Обновите приложение», ниже рекомендуемой — показывает плашку.")}</div>
      {error ? <p className="err" role="alert">{error}</p> : null}
      {versions ? <div className="tablewrap"><table className="admtable"><thead><tr><th>{t("Магазин")}</th>
        <th>{t("Обязательная")}</th><th>{t("Рекомендуемая")}</th><th>{t("Ссылка на приложение")}</th><th /></tr></thead>
        <tbody>{versions.map((row) => <StoreVersionRow key={`${row.store}:${row.updated_at}`} row={row} onSaved={load} />)}</tbody>
      </table></div> : <p role="status">{t("Загрузка…")}</p>}
    </section>
    <section className="panel section-gap" data-testid="admin-app-updates">
      <h3>{t("Expo Updates")}</h3>
      <div className="cap">{t("Новый JS приложения: выкладка — mobile/scripts/ota-publish.sh. Сначала его получают только сборки разработчика, после «Всем» — все. Обновление получают только сборки его магазина; «Всем» и «Откатить» — тоже в пределах магазина.")}</div>
      {updates === null ? <p role="status">{t("Загрузка…")}</p> : updates.length === 0 ? <p>{t("Обновлений пока не было.")}</p>
        : <div className="tablewrap"><table className="admtable"><thead><tr><th>{t("Обновление")}</th><th>{t("Размер")}</th><th>{t("Канал")}</th><th>{t("Кому")}</th>
          <th>{t("Выложено")}</th><th>{t("Перешли")}</th><th>{t("Не запустилось")}</th><th>{t("Заметка")}</th><th /></tr></thead>
          <tbody>{updates.map((u) => <tr key={u.id} data-testid={`app-update-${u.runtime_version}-${u.number}`}
            className={u.rolled_back_at ? "dim" : undefined}>
            <td><code>{appVersionLabel(u.runtime_version, u.number)}</code>{u.critical ? ` · ${t("критическое")}` : ""}</td>
            <td data-testid="app-update-size" style={{ whiteSpace: "nowrap" }}>{u.size === null ? "—" : appFileSize(u.size, L)}
              {u.patches.map((p) => <div key={p.from ?? "build"} className="dim">
                {t("патч от {0} — {1}", appVersionLabel(u.runtime_version, p.from), appFileSize(p.size, L))}</div>)}</td>
            <td data-testid="app-update-store">{STORES[u.store] ?? u.store}</td>
            <td>{u.channel === "production" ? t("все") : t("дев-сборки")}</td>
            <td>{when(u.created_at)}{u.rolled_back_at ? <><br />{t("откачено")} {when(u.rolled_back_at)}</> : null}</td>
            <td>{u.adopted}</td><td>{u.failed}{u.alerted_at ? ` · ${t("админам сообщено")}` : ""}</td>
            <td>{u.restores ? t("откат к {0}", appVersionLabel(u.runtime_version, u.restores)) : u.note}</td>
            <td style={{ whiteSpace: "nowrap" }}>{!u.rolled_back_at && u.channel === "test" ? <button type="button" className="btn sm" disabled={busy === u.id}
                onClick={() => void act(u, "promote")} data-testid="app-update-promote">{t("Всем")}</button> : null}{" "}
              {!u.rolled_back_at ? <button type="button" className="btn ghost sm" disabled={busy === u.id}
                onClick={() => void act(u, "rollback")} data-testid="app-update-rollback">{t("Откатить")}</button> : null}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>
    <AdminAppUpdateLog />
    <AdminAppDevices />
  </>;
}
