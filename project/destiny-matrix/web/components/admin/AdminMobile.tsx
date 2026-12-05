"use client";

import { useEffect, useState } from "react";
import { ApiError, type AdminAppVisitGroupRow } from "@/lib/api";
import { Pagination } from "@/components/account/Notifications";
import AdminAppReleases from "./AdminAppReleases";
import DeviceVisits from "./DeviceVisits";
import { AppVisitCells, AppVisitHead, Logins, appVisitKey, type VisitSort } from "./UserVisits";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";

const SIZE = 50;

// «Мобильное»: a row per device group of every account and of launches without one; «Все визиты» — each launch of the device
export default function AdminMobile() {
  const { t, api } = useAdminLocale();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: AdminAppVisitGroupRow[]; total: number } | null>(null);
  const [device, setDevice] = useState<string | null>(null);
  const [sort, setSort] = useState<VisitSort>("first");
  const [error, setError] = useAdminMessage();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    void api.admin.appVisits(page, SIZE, sort).then((result) => { if (live) { setData(result); setError(null); } })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err : "Не удалось загрузить визиты."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [api, page, sort, setError]);
  return <><AdminAppReleases /><section className="panel section-gap" data-testid="admin-mobile">
    <h3>{t("Мобильные визиты")}</h3>
    <div className="cap">{t("Одна строка — устройство и язык; версия — последнего запуска. Логины — все аккаунты, входившие с него, первым — с наибольшим временем в приложении; больше двух — остальные за глазиком. Установки — по значку, в «Стране» — все страны запусков по IP. Даты — первый и последний запуск, длительность — сумма визитов. Каждый запуск со своей версией — «Действия → Все визиты».")}</div>
    {error ? <p className="err" role="alert">{error}</p> : null}
    {loading && !data ? <p role="status">{t("Загрузка…")}</p>
      : !data?.items.length ? <p>{t("Запусков приложения пока нет.")}</p>
      : <div className="tablewrap"><table className="admtable" data-testid="admin-app-visits">
        <thead><tr><th>{t("Логин")}</th><AppVisitHead grouped sort={sort} onSort={(next) => { if (next !== sort) { setPage(1); setSort(next); } }} /></tr></thead>
        <tbody>{data.items.map((item) => <tr key={appVisitKey(item)}>
          <td data-testid="app-visit-logins"><Logins users={item.users} /></td>
          <AppVisitCells item={item} user={item.users} actions={item.device
            ? [{ label: t("Все визиты"), testId: "visit-action-all", onSelect: () => setDevice(item.device) }] : []} />
        </tr>)}</tbody>
      </table></div>}
    {data && data.total > SIZE ? <Pagination page={page} size={SIZE} total={data.total} onChange={setPage} disabled={loading} /> : null}
    {device ? <DeviceVisits device={device} onClose={() => setDevice(null)} /> : null}
  </section></>;
}
