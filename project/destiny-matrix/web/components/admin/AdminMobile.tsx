"use client";

import { useEffect, useState } from "react";
import { ApiError, type AdminAppVisitRow } from "@/lib/api";
import { Pagination } from "@/components/account/Notifications";
import AdminAppReleases from "./AdminAppReleases";
import { AppVisitCells, AppVisitHead } from "./UserVisits";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";

const SIZE = 50;

// «Мобильное»: the app launches of every account and without one, the same rows as a person's «Визиты» plus the login
export default function AdminMobile() {
  const { t, api } = useAdminLocale();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: AdminAppVisitRow[]; total: number } | null>(null);
  const [error, setError] = useAdminMessage();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    void api.admin.appVisits(page, SIZE).then((result) => { if (live) { setData(result); setError(null); } })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err : "Не удалось загрузить визиты."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [api, page, setError]);
  return <><AdminAppReleases /><section className="panel section-gap" data-testid="admin-mobile">
    <h3>{t("Мобильные приложения")}</h3>
    <div className="cap">{t("Одна строка — установка, аккаунт, версия приложения, ID AppMetrica, ID Firebase и страна по IP. Запуски без входа видны тоже; после входа они переходят к аккаунту. Даты — первый и последний запуск с этим набором.")}</div>
    {error ? <p className="err" role="alert">{error}</p> : null}
    {loading && !data ? <p role="status">{t("Загрузка…")}</p>
      : !data?.items.length ? <p>{t("Запусков приложения пока нет.")}</p>
      : <div className="tablewrap"><table className="admtable" data-testid="admin-app-visits">
        <thead><tr><th>{t("Логин")}</th><AppVisitHead /></tr></thead>
        <tbody>{data.items.map((item) => <tr key={`${item.user?.id ?? 0}:${item.install_id}:${item.app_version}:${item.appmetrica_id}:${item.firebase_id}:${item.country}`}>
          <td>{item.user ? <>#{item.user.id}<br />{item.user.email}</> : <span className="muted">{t("без входа")}</span>}</td><AppVisitCells item={item} />
        </tr>)}</tbody>
      </table></div>}
    {data && data.total > SIZE ? <Pagination page={page} size={SIZE} total={data.total} onChange={setPage} disabled={loading} /> : null}
  </section></>;
}
