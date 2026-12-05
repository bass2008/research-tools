"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, type AdminAppUpdateEvent } from "@/lib/api";
import { Pagination } from "@/components/account/Notifications";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";
import { appVersionLabel } from "@/lib/appVersion";

const STORES: Record<string, string> = { rustore: "RuStore", google: "Google Play", apple: "App Store" };

const SIZE = 50;

export default function AdminAppUpdateLog() {
  const { t, api, when } = useAdminLocale();
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: AdminAppUpdateEvent[]; total: number } | null>(null);
  const [error, setError] = useAdminMessage();
  const load = useCallback(() => {
    void api.admin.appUpdateEvents(kind, page, SIZE).then((result) => { setData(result); setError(null); })
      .catch((err) => setError(err instanceof ApiError ? err : "Не удалось загрузить журнал."));
  }, [api, kind, page, setError]);
  useEffect(() => { load(); }, [load]);
  const name = (e: AdminAppUpdateEvent, n: number | null) => appVersionLabel(e.runtime_version, n);
  const what = (e: AdminAppUpdateEvent) => e.kind === "applied" ? t("перешло на {0}", name(e, e.update))
    : e.kind === "failed" ? t("не запустилось {0}", name(e, e.update)) : t("вернулось на {0}", e.runtime_version);
  return <section className="panel section-gap" data-testid="admin-app-update-log">
    <h3>{t("Журнал обновлений")}</h3>
    <div className="cap">{t("Что произошло с обновлениями на каждом устройстве: со слов приложения при проверке обновлений.")}</div>
    <label>{t("Событие")}{" "}<select value={kind} data-testid="app-update-log-kind" onChange={(e) => { setKind(e.target.value); setPage(1); }}>
      <option value="">{t("Все события")}</option><option value="applied">{t("Перешло")}</option>
      <option value="failed">{t("Не запустилось")}</option><option value="embedded">{t("Вернулось на JS сборки")}</option>
    </select></label>
    {error ? <p className="err" role="alert">{error}</p> : null}
    {data === null ? <p role="status">{t("Загрузка…")}</p> : data.items.length === 0 ? <p>{t("Событий пока нет.")}</p>
      : <div className="tablewrap"><table className="admtable"><thead><tr><th>{t("Время")}</th><th>{t("Устройство")}</th>
        <th>{t("Аккаунт")}</th><th>{t("Канал")}</th><th>{t("Событие")}</th><th>{t("Подробности")}</th></tr></thead>
        <tbody>{data.items.map((e) => <tr key={e.id} data-testid={`app-update-event-${e.kind}`} className={e.kind === "failed" ? "err" : undefined}>
          <td>{when(e.created_at)}</td>
          <td>{e.label || e.model || "—"}<br /><code className="dim">{e.client_id.slice(0, 8)}</code></td>
          <td>{e.account ? <>#{e.account.id}<br />{e.account.email ?? "—"}</> : t("без входа")}</td>
          <td data-testid="app-update-event-channel">{e.store ? STORES[e.store] : "—"}</td>
          <td>{what(e)}</td>
          <td>{e.kind === "failed" ? (e.error || "—") : e.previous !== null ? t("было {0}", name(e, e.previous))
            : e.kind === "applied" ? t("было {0}", e.runtime_version) : "—"}</td>
        </tr>)}</tbody>
      </table></div>}
    {data && data.total > SIZE ? <Pagination page={page} size={SIZE} total={data.total} onChange={setPage} /> : null}
  </section>;
}
