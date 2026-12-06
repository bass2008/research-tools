"use client";

import { useEffect, useState } from "react";
import { ApiError, type AdminAppLaunchRow } from "@/lib/api";
import { Pagination } from "@/components/account/Notifications";
import { AppVisitCells, AppVisitHead } from "./UserVisits";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";
import AdminModal from "./AdminModal";
import ShortEmail from "./ShortEmail";

export const SIZE = 20;

export default function DeviceVisits({ device, onClose }: { device: string; onClose: () => void }) {
  const { t, api } = useAdminLocale();
  const [data, setData] = useState<{ items: AdminAppLaunchRow[]; total: number } | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useAdminMessage();

  useEffect(() => {
    let live = true;
    setLoading(true);
    void api.admin.deviceVisits(device, page, SIZE).then((result) => { if (live) setData(result); })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err : "Не удалось загрузить визиты."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [api, device, page, setError]);

  return (
    <AdminModal title={t("Все визиты")} testId="device-visits-dialog" onClose={onClose}>
      <div className="cap"><code>{device}</code></div>
      {error ? <p className="err" role="alert">{error}</p> : null}
      {data ? <DeviceLaunches data={data} page={page} loading={loading} onPage={setPage} />
        : error ? null : <p role="status">{t("Загрузка…")}</p>}
      <button type="button" className="btn ghost sm" onClick={onClose}>{t("Закрыть")}</button>
    </AdminModal>
  );
}

// every launch of the device, its account first; pages past SIZE
export function DeviceLaunches({ data, page, loading, onPage }: {
  data: { items: AdminAppLaunchRow[]; total: number }; page: number; loading: boolean; onPage: (page: number) => void;
}) {
  const { t } = useAdminLocale();
  return <>
    <div className="visits-scroll"><table className="admin-table" data-testid="device-visits">
      <thead><tr><th>{t("Логин")}</th><AppVisitHead grouped={false} device={false} /></tr></thead>
      <tbody>{data.items.map((item) => <tr key={item.id}>
        <td>{item.user ? <>#{item.user.id}<br /><ShortEmail email={item.user.email} /></> : <span className="muted">{t("без входа")}</span>}</td>
        <AppVisitCells item={item} user={item.user} device={false} /></tr>)}</tbody>
    </table></div>
    {data.total > SIZE ? <Pagination page={page} size={SIZE} total={data.total} onChange={onPage} disabled={loading} /> : null}
  </>;
}
