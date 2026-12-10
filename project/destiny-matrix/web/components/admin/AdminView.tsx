"use client";

import { forLocale as localizedHoldings } from "@/lib/holdings";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";

// Админка: только чтение. Права проверяет апстрим по списку почт в своём конфиге, поэтому
// «спрятать ссылку» здесь — вопрос удобства, а не безопасности: без админской куки BFF отдаст 404.
import Link from "@/components/ui/LocalizedLink";
import { useEffect, useState } from "react";

import { ApiError, type AdminPayment, type AdminReportJob, type AdminUser,
         type AdminUserSort, type SweepRun } from "@/lib/api";
import { buildInfo } from "@/lib/version";
import { useSession } from "@/components/account/useSession";
import ActionsMenu from "@/components/admin/ActionsMenu";
import AdminPulse from "@/components/admin/AdminPulse";
import AdminSecurityAudit from "@/components/admin/AdminSecurityAudit";
import AdminMobile from "@/components/admin/AdminMobile";
import AdminNotifications from "./AdminNotifications";
import AdminIndividualReadings from "./AdminIndividualReadings";
import AdminSettings from "@/components/admin/AdminSettings";
import UserActions from "@/components/admin/UserActions";
import { USER_SEEN_HEADS, UserSeenCells } from "./UserSeen";
import Tabs from "@/components/ui/Tabs";
import ShortEmail from "./ShortEmail";

const USER_SIZES = [10, 25, 50, 100];

// Access is checked before any admin request: a guest or a regular account never fires them.
// The session is rechecked on every return to the tab; until it settles the panel stays mounted.
export default function AdminView({ deployedAt }: { deployedAt: string }) {
  const { t } = useAdminLocale();
  const session = useSession();
  const [granted, setGranted] = useState(false);
  const settled = session.status === "user" || session.status === "guest";
  const admin = session.status === "user" && session.admin;
  if (settled && granted !== admin) setGranted(admin);
  if (admin || (granted && !settled)) return <AdminData deployedAt={deployedAt} />;
  if (session.status === "loading") return <p className="dim">{t("Смотрим…")}</p>;
  const reason = session.status === "guest" ? t("Войдите под учётной записью администратора.")
    : session.status === "user" ? t("У этой учётной записи нет прав администратора.")
      : session.error ?? t("Не удалось проверить вход.");
  return (
    <div className="panel narrow">
      <h3>{t("Админка недоступна")}</h3>
      <p className="dim">{reason}</p>
      <Link className="btn wide" href={session.status === "guest" ? "/login" : "/account"}>
        {session.status === "guest" ? t("Войти") : t("В кабинет")}</Link>
    </div>
  );
}

function AdminData({ deployedAt }: { deployedAt: string }) {
  const { L, t, api, when, money, price, paymentTargetLabel, counted, providerLabel } = useAdminLocale();
  const { holdingLines } = localizedHoldings(L);
/** Что у пользователя открыто — одной строкой, из той же сводки прав, что и кабинет. */
function accessLine(u: AdminUser): string {
  const lines = holdingLines(u.holdings ?? []).map((line) => line.text);
  return lines.length ? lines.join(" · ") : t("нет прав");
}


  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [notices, setNotices] = useState<HTMLElement | null>(null);
  // Список растёт, а в каждой строке считаются права и покупки: отдаём страницами.
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersPage, setUsersPage] = useState(1);
  const [usersSize, setUsersSize] = useState(10);
  const [usersSort, setUsersSort] = useState<AdminUserSort>("last_seen_at");
  const [usersOrder, setUsersOrder] = useState<"asc" | "desc">("desc");
  const [payments, setPayments] = useState<AdminPayment[] | null>(null);
  // payments and sweeps grow without bound: the newest page, the summary comes from the api
  const [paymentsTotal, setPaymentsTotal] = useState(0);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [paymentsSize, setPaymentsSize] = useState(10);
  const [paidSummary, setPaidSummary] = useState<{ count: number; amount: number; foreign: { currency: string; amount: number }[]; tests: number }>(
    { count: 0, amount: 0, foreign: [], tests: 0 });
  const [jobs, setJobs] = useState<AdminReportJob[] | null>(null);
  const [jobsTotal, setJobsTotal] = useState(0);
  const [jobsRunning, setJobsRunning] = useState(0);
  const [jobsFailed, setJobsFailed] = useState(0);
  const [jobsPage, setJobsPage] = useState(1);
  const [jobsSize, setJobsSize] = useState(10);
  const [sweeps, setSweeps] = useState<SweepRun[] | null>(null);
  const [sweepsTotal, setSweepsTotal] = useState(0);
  const [sweepsPage, setSweepsPage] = useState(1);
  const [sweepsSize, setSweepsSize] = useState(10);
  const [avgSeconds, setAvgSeconds] = useState<number | null>(null);
  const [error, setError] = useAdminMessage();
  // доступ закрыт: экран заменяется целиком, частичной админки для постороннего не бывает
  const [denied, setDenied] = useAdminMessage();
  const [refunding, setRefunding] = useState<number | null>(null);
  // Отказ возврата живёт отдельно от общей ошибки: раньше он уходил в setError, и вместо сообщения
  // у строки админка целиком подменялась экраном «Админка недоступна» — проверить, прошли ли
  // деньги, становилось нечем.
  const [refundError, setRefundError] = useAdminMessage();

  // Ссылка на файл подписана и живёт час, поэтому запрашиваем её в момент нажатия, а не держим
  // в таблице: открытая полдня админка иначе отдавала бы просроченные ссылки.
  const [downloading, setDownloading] = useState<number | null>(null);
  const [rebuilding, setRebuilding] = useState<number | null>(null);

  const reloadUsers = () => {
    void api.admin.users(usersPage, usersSize, usersSort, usersOrder)
      .then((u) => { setUsers(u.items); setUsersTotal(u.total); })
      .catch(() => /* quiet: the admin's list stays as it was; netwatch reports the request */ undefined);
  };

  // Готовый файл живёт в хранилище и сам не обновляется: если в нём оказалось не то, заменить
  // его можно только новой печатью.
  const rebuild = async (job: AdminReportJob) => {
    setRebuilding(job.id);
    setError(null);
    try {
      await api.admin.reportRebuild(job.id);
      await loadReports();
    } catch (err) {
      setError(err instanceof ApiError ? err : "Пересоздать не вышло.");
    } finally {
      setRebuilding(null);
    }
  };

  const download = async (job: AdminReportJob) => {
    setDownloading(job.id);
    setError(null);
    try {
      const { url } = await api.admin.reportLink(job.id);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      setError(err instanceof ApiError ? err : "Файл не отдался.");
      await loadReports();
    } finally {
      setDownloading(null);
    }
  };

  // Возврат необратим и трогает деньги, поэтому спрашиваем подтверждение и называем платёж целиком:
  // у покупателя с двумя оплатами сумма и почта совпадают, и по ним строки не различить.
  const refund = async (p: AdminPayment) => {
    const preview = await api.admin.refundPreview(p.id).catch(() => /* quiet: the confirmation asks without the preview */ null);
    const ok = window.confirm(
      t("Вернуть {0} покупателю {1}?\n", price(p), p.email) +
        t("Платёж {0}, {1}.\n", p.external_id, paymentTargetLabel(p)) +
        (preview ? `${preview.outcome}\n` : "") +
        t("Покупателю уйдёт письмо. Отменить возврат нельзя."),
    );
    if (!ok) return;
    setRefunding(p.id);
    setRefundError(null);
    try {
      const answer = await api.admin.refund(p.id);
      // Сразу правим нажатую строку, чтобы результат возврата был виден без ожидания сети.
      setPayments((rows) =>
        (rows ?? []).map((row) =>
          row.id === p.id
            ? {
                ...row,
                state: "refunded" as const,
                refunded_at: answer.refunded_at ?? new Date().toISOString(),
              }
            : row,
        ),
      );
      // Обе таблицы должны быть одним снимком. Пока перечитывались только люди, платёж,
      // пришедший между открытием админки и возвратом, попадал в покупатели, но отсутствовал
      // в платежах до F5.
      void Promise.allSettled([api.admin.users(usersPage, usersSize, usersSort, usersOrder), api.admin.payments(paymentsPage, paymentsSize)]).then(([freshUsers, freshPayments]) => {
        if (freshUsers.status === "fulfilled") setUsers(freshUsers.value.items);
        if (freshPayments.status === "fulfilled") showPayments(freshPayments.value);
      });
    } catch (err) {
      setRefundError(err instanceof ApiError ? err : "Возврат не прошёл.");
    } finally {
      setRefunding(null);
    }
  };

  // Списки грузятся по отдельности: раньше один Promise.all ронял весь экран целиком, и отказ
  // второстепенной сводки уносил с собой состояние сервера, людей и платежи.
  function showPayments(p: { items: AdminPayment[]; total: number; paid_count: number; paid_amount: number;
    paid_foreign?: { currency: string; amount: number }[]; test_count?: number }) {
    setPayments(p.items);
    setPaymentsTotal(p.total);
    setPaidSummary({ count: p.paid_count, amount: p.paid_amount, foreign: p.paid_foreign ?? [], tests: p.test_count ?? 0 });
  }

  // Отказ в доступе — это не «часть данных не пришла»: посторонний не должен видеть ни одной
  // таблицы, даже пустой. Апстрим отвечает 404, а не 403: существование админки он не подтверждает.
  function failed(err: unknown) {
    if (err instanceof ApiError && [401, 403, 404].includes(err.status)) {
      setDenied(err);
      return;
    }
    setError((was) => was ?? (err instanceof ApiError ? err : "Часть данных не пришла."));
  }

  useEffect(() => {
    void api.admin.payments(paymentsPage, paymentsSize).then(showPayments).catch(failed);
  }, [paymentsPage, paymentsSize, api]);

  useEffect(() => {
    void api.admin.sweeps(sweepsPage, sweepsSize).then((s) => { setSweeps(s.items); setSweepsTotal(s.total); }).catch(failed);
  }, [sweepsPage, sweepsSize, api]);

  // Очередь печати тоже страницами: сводка «в работе / с ошибкой» приходит по всей очереди.
  useEffect(() => {
    void loadReports();
  }, [jobsPage, jobsSize, api]);

  function loadReports() {
    return api.admin.reports(jobsPage, jobsSize)
      .then((r) => {
        setJobs(r.items);
        setJobsTotal(r.total);
        setJobsRunning(r.running);
        setJobsFailed(r.failed);
        setAvgSeconds(r.avg_seconds);
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && [401, 403, 404].includes(err.status)) setDenied(err);
        else setError((was) => was ?? "Очередь печати не пришла.");
      });
  }

  // Список людей перезапрашивается при смене страницы и размера — остальные таблицы не трогаем.
  useEffect(() => {
    void api.admin.users(usersPage, usersSize, usersSort, usersOrder)
      .then((u) => { setUsers(u.items); setUsersTotal(u.total); })
      .catch((err: unknown) => {
        if (err instanceof ApiError && [401, 403, 404].includes(err.status)) setDenied(err);
        else setError((was) => was ?? "Список людей не пришёл.");
      });
  }, [usersPage, usersSize, usersSort, usersOrder, api]);

  const sortUsers = (key: AdminUserSort) => {
    if (key === usersSort) setUsersOrder((was) => (was === "desc" ? "asc" : "desc"));
    else {
      setUsersSort(key);
      setUsersOrder(key === "email" ? "asc" : "desc");
    }
    setUsersPage(1);
  };
  const userHead = (key: AdminUserSort, label: string) => (
    <th key={key} aria-sort={usersSort === key ? (usersOrder === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" className="sorter" data-testid={`users-sort-${key}`} onClick={() => sortUsers(key)}>
        {label}{usersSort === key ? (usersOrder === "asc" ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );


  const build = buildInfo();

  if (denied) {
    return (
      <div className="panel narrow">
        <h3>{t("Админка недоступна")}</h3>
        <p className="dim">{denied}</p>
        <Link className="btn wide" href="/account">
          {t("В кабинет")}</Link>
      </div>
    );
  }

  return (
    <>
      {error ? (
        <div className="err" role="alert" aria-live="assertive" data-testid="admin-partial-error">
          {t("Часть данных не пришла: ")}{error} {t(" Обновите страницу — остальное на экране настоящее.")}</div>
      ) : null}

      <Tabs bar="cabinet-tabs" items={[
        { key: "main", title: t("Главная"), body: <>
          <AdminPulse />

          <AdminSecurityAudit />

          <div className="panel">
            <h3>{t("Версия на сервере")}</h3>
            <div className="cap">{t("Вшита в образ на сборке — совпадает с тем, что реально запущено")}</div>
            <dl className="kv">
              <dt>{t("Коммит")}</dt>
              <dd data-testid="build-commit">
                {build.commit} · {build.branch}
              </dd>
              <dt>{t("Собрано")}</dt>
              <dd>{build.builtAt}</dd>
              <dt>{t("Выложено")}</dt>
              <dd data-testid="deployed-at">{deployedAt}</dd>
              <dt>{t("Проверить снаружи")}</dt>
              <dd>
                <a href="/version/current.txt" target="_blank" rel="noreferrer">
                  /version/current.txt
                </a>
              </dd>
            </dl>
          </div>

          <div className="panel section-gap">
            <h3>{t("Пользователи")}</h3>
            <div className="cap">
              {users ? t("{0} всего", counted(usersTotal, "человек", "человека", "человек")) : t("загружаем…")}
              {payments
                ? t(" · оплачено {0} за ", [price({ amount: paidSummary.amount }), ...paidSummary.foreign.map(price)].join(" + ")) +
                  `${counted(paidSummary.count, "платёж", "платежа", "платежей")}` +
                  (paidSummary.tests ? t(" · тестовых {0}", paidSummary.tests) : "") +
                  t(" · всего {0}", counted(paymentsTotal, "заявка", "заявки", "заявок"))
                : ""}
            </div>
            <div className="admin-notices" ref={setNotices} data-testid="admin-notices" />
            <div className="tablewrap">
              <table className="admtable" data-testid="admin-users">
                <thead>
                  <tr>
                    {userHead("id", "ID")}
                    {userHead("email", t("Почта"))}
                    {userHead("payments", t("Платежей"))}
                    {userHead("spent", t("Уплачено"))}
                    {userHead("access", t("Доступ"))}
                    {USER_SEEN_HEADS.map(([key, label]) => userHead(key, t(label)))}
                    {userHead("created_at", t("Зарегистрирован"))}
                    <th className="act">{t("Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {users === null ? (
                    <tr>
                      <td colSpan={9} className="skeleton">
                        {t("Загружаем…")}</td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id} data-testid="admin-user-row">
                        <td className="num">{u.id}</td>
                        <td>
                          <Link href={`/admin/users/${u.id}`}><ShortEmail email={u.email} /></Link>
                          {u.is_admin ? <span className="badge sub">{t("админ")}</span> : null}
                        </td>
                        <td>{u.payments}</td>
                        <td className="num">{money(u.spent)} ₽</td>
                        <td className="acc">{accessLine(u)}</td>
                        <UserSeenCells user={u} />
                        <td className="small">{when(u.created_at)}</td>
                        <td className="act">
                          <UserActions user={u} onGranted={reloadUsers} notices={notices} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div
              data-testid="users-pager"
              style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}
            >
              <button type="button" className="btn ghost sm" disabled={usersPage <= 1}
                      data-testid="users-prev"
                      onClick={() => setUsersPage((p) => Math.max(1, p - 1))}>
                {t("Назад")}</button>
              <span className="dim">
                {t("Стр. ")}{usersPage} {t(" из ")}{Math.max(1, Math.ceil(usersTotal / usersSize))}
              </span>
              <button type="button" className="btn ghost sm"
                      disabled={usersPage >= Math.ceil(usersTotal / usersSize)}
                      data-testid="users-next"
                      onClick={() => setUsersPage((p) => p + 1)}>
                {t("Вперёд")}</button>
              <label className="dim">
                {t("На странице:")}{" "}
                <select value={usersSize} data-testid="users-size"
                        onChange={(e) => { setUsersSize(Number(e.target.value)); setUsersPage(1); }}>
                  {USER_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          </div>

          <AdminSettings />
        </> },
        { key: "payments", title: t("Платежи"), body: <>
          <div className="panel section-gap" id="payments">
            <h3>{t("Все платежи")}</h3>
            <div className="cap">{t("Цена в строке — снимок тарифа на момент покупки")}</div>
            {refundError ? (
              <p className="err" data-testid="refund-error" role="status">
                {t("Возврат не прошёл: ")}{refundError}{t(". Деньги могли не уйти — проверьте строку платежа.")}</p>
            ) : null}
            <div className="tablewrap">
              <table className="admtable" data-testid="admin-payments">
                <thead>
                  <tr>
                    <th>{t("Когда")}</th>
                    <th>{t("Почта")}</th>
                    <th>{t("Тариф")}</th>
                    <th>{t("Сумма")}</th>
                    <th>{t("Статус")}</th>
                    <th>{t("Провайдер")}</th>
                    <th>{t("За какую дату")}</th>
                    <th>{t("Номер")}</th>
                    <th className="act">{t("Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments === null ? (
                    <tr>
                      <td colSpan={9} className="skeleton">
                        {t("Загружаем…")}</td>
                    </tr>
                  ) : payments.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="dim">
                        {t("Платежей нет.")}</td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id} data-testid="admin-payment-row">
                        <td className="small">{when(p.paid_at ?? p.created_at)}</td>
                        <td>
                          <Link href={`/admin/users/${p.user_id}`}><ShortEmail email={p.email} /></Link>
                        </td>
                        <td>{p.tariff.display_name ?? p.tariff.name ?? "—"}</td>
                        <td className="num">{price(p)}{p.test ? <span className="dim small" data-testid="admin-payment-test"> · {t("тест")}</span> : null}</td>
                        {/* состояние ещё и атрибутом: по тексту проверять ненадёжно — «не оплачен»
                            содержит «оплачен» как подстроку */}
                        <td data-paid={p.state === "paid" ? "1" : "0"}>
                          {p.state === "refunded"
                            ? t("возвращён")
                            : p.state === "paid"
                              ? t("оплачен")
                              : p.state === "abandoned"
                                ? t("брошен")
                                : p.state === "failed"
                                  ? t("не прошёл")
                                  : t("не оплачен")}
                        </td>
                        <td className="small" style={{ whiteSpace: "nowrap" }} data-testid="payment-provider">{providerLabel(p.provider_kind)}</td>
                        <td className="small" data-testid="payment-target">{paymentTargetLabel(p)}</td>
                        <td className="small">{p.external_id}</td>
                        <td className="act">
                          {p.state === "paid" ? (
                            <ActionsMenu testId="payment-actions" busy={refunding === p.id}
                              label={refunding === p.id ? t("Возвращаем…") : undefined}
                              actions={[{ label: t("Вернуть"), testId: "refund", onSelect: () => void refund(p) }]} />
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div
              data-testid="payments-pager"
              style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}
            >
              <button type="button" className="btn ghost sm" disabled={paymentsPage <= 1}
                      data-testid="payments-prev"
                      onClick={() => setPaymentsPage((p) => Math.max(1, p - 1))}>
                {t("Назад")}</button>
              <span className="dim">
                {t("Стр. ")}{paymentsPage} {t(" из ")}{Math.max(1, Math.ceil(paymentsTotal / paymentsSize))}
              </span>
              <button type="button" className="btn ghost sm"
                      disabled={paymentsPage >= Math.ceil(paymentsTotal / paymentsSize)}
                      data-testid="payments-next"
                      onClick={() => setPaymentsPage((p) => p + 1)}>
                {t("Вперёд")}</button>
              <label className="dim">
                {t("На странице:")}{" "}
                <select value={paymentsSize} data-testid="payments-size"
                        onChange={(e) => { setPaymentsSize(Number(e.target.value)); setPaymentsPage(1); }}>
                  {USER_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          </div>

          <div className="panel section-gap">
            <h3>{t("Досверка платежей")}</h3>
            <div className="cap">
              {sweeps === null
                ? t("Опрос провайдера по платежам, о которых не пришло уведомление")
                : sweepsTotal === 0
                  ? t("Прогонов не было: незакрытых платежей не появлялось")
                  : sweepsPage > 1 || sweeps.length === 0
                    ? t("Прогонов: {0}", sweepsTotal)
                    : t("Прогонов: {0} · последний опросил {1}, ", sweepsTotal, sweeps[0].checked) +
                      t("изменилось {0}", sweeps[0].changed)}
            </div>
            <div className="tablewrap">
              <table className="admtable" data-testid="admin-sweeps">
                <thead>
                  <tr>
                    <th>{t("Начало")}</th>
                    <th>{t("Статус")}</th>
                    <th>{t("Опрошено")}</th>
                    <th>{t("Изменилось")}</th>
                    <th>{t("Заняло")}</th>
                    <th>{t("Заявки")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sweeps === null ? (
                    <tr>
                      <td colSpan={7} className="skeleton">
                        {t("Загружаем…")}</td>
                    </tr>
                  ) : sweeps.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="dim">
                        {t("Пока нечего было досверять.")}</td>
                    </tr>
                  ) : (
                    sweeps.map((s) => (
                      <tr key={s.id} data-testid="admin-sweep-row">
                        <td className="small">{when(s.started_at)}</td>
                        <td title={s.error ?? undefined}>{s.status === "done" ? t("готов") : t("идёт")}</td>
                        <td className="num">{s.checked}</td>
                        <td className="num">{s.changed}</td>
                        <td className="num">{s.seconds === null ? "—" : t("{0} с", s.seconds)}</td>
                        <td className="small">
                          {s.log.length === 0
                            ? "—"
                            : s.log.map((row, i) => <span key={i}>{i > 0 ? "; " : ""}<ShortEmail email={row.email} />
                                {`${row.provider_kind ? ` (${providerLabel(row.provider_kind)})` : ""}: ${row.was}${row.now ? ` → ${row.now}` : ""}`
                                  + (row.error ? ` (${row.error})` : "")}</span>)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div
              data-testid="sweeps-pager"
              style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}
            >
              <button type="button" className="btn ghost sm" disabled={sweepsPage <= 1}
                      data-testid="sweeps-prev"
                      onClick={() => setSweepsPage((p) => Math.max(1, p - 1))}>
                {t("Назад")}</button>
              <span className="dim">
                {t("Стр. ")}{sweepsPage} {t(" из ")}{Math.max(1, Math.ceil(sweepsTotal / sweepsSize))}
              </span>
              <button type="button" className="btn ghost sm"
                      disabled={sweepsPage >= Math.ceil(sweepsTotal / sweepsSize)}
                      data-testid="sweeps-next"
                      onClick={() => setSweepsPage((p) => p + 1)}>
                {t("Вперёд")}</button>
              <label className="dim">
                {t("На странице:")}{" "}
                <select value={sweepsSize} data-testid="sweeps-size"
                        onChange={(e) => { setSweepsSize(Number(e.target.value)); setSweepsPage(1); }}>
                  {USER_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          </div>
        </> },
        { key: "reports", title: t("Отчёты"), body: <>
          <div className="panel section-gap">
            <h3>{t("Очередь отчётов")}</h3>
            <div className="cap">
              {jobs === null
                ? t("Печать PDF: что запрашивали и сколько это заняло")
                : t("Печатей: {0} · в работе: {1}", jobsTotal, jobsRunning) +
                  t(" · с ошибкой: {0}", jobsFailed) +
                  (avgSeconds ? t(" · в среднем {0} с", avgSeconds) : "")}
            </div>
            <div className="tablewrap">
              <table className="admtable" data-testid="admin-reports">
                <thead>
                  <tr>
                    <th>{t("Начало")}</th>
                    <th>{t("Почта")}</th>
                    <th>{t("Матрица")}</th>
                    <th>{t("Статус")}</th>
                    <th>{t("Заняло")}</th>
                    <th>{t("Размер")}</th>
                    <th className="act">{t("Файл")}</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs === null ? (
                    <tr>
                      <td colSpan={7} className="skeleton">
                        {t("Загружаем…")}</td>
                    </tr>
                  ) : jobs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="dim">
                        {t("PDF ещё никто не печатал.")}</td>
                    </tr>
                  ) : (
                    jobs.map((j) => (
                      <tr key={j.id} data-testid="admin-report-row">
                        <td className="small">{when(j.started_at ?? j.created_at)}</td>
                        <td>
                          <Link href={`/admin/users/${j.user_id}`}><ShortEmail email={j.email} /></Link>
                        </td>
                        <td className="num">{j.matrix_id}</td>
                        <td title={j.error ?? undefined}>
                          {j.status === "done" ? t("готов") : j.status === "running" ? t("печатается") : j.status === "expired" ? t("файл больше не хранится") : t("ошибка")}
                        </td>
                        <td className="num">{j.seconds === null ? "—" : t("{0} с", j.seconds)}</td>
                        <td className="num">
                          {j.size_bytes === null ? "—" : t("{0} КБ", Math.round(j.size_bytes / 1024))}
                        </td>
                        <td className="act">
                          {j.status === "done" ? (
                            <button
                              type="button"
                              className="btn ghost sm"
                              data-testid="report-download"
                              disabled={downloading === j.id}
                              onClick={() => download(j)}
                            >
                              {downloading === j.id ? t("Готовим…") : t("Скачать")}
                            </button>
                          ) : (
                            <span className="dim">—</span>
                          )}
                          <button
                            type="button"
                            className="btn ghost sm"
                            data-testid="report-rebuild"
                            title={t("Напечатать этот разбор заново")}
                            disabled={rebuilding === j.id || j.status === "running"}
                            onClick={() => rebuild(j)}
                          >
                            {rebuilding === j.id ? t("Печатаем…") : t("Пересоздать")}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div
              data-testid="reports-pager"
              style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}
            >
              <button type="button" className="btn ghost sm" disabled={jobsPage <= 1}
                      data-testid="reports-prev"
                      onClick={() => setJobsPage((p) => Math.max(1, p - 1))}>
                {t("Назад")}</button>
              <span className="dim">
                {t("Стр. ")}{jobsPage} {t(" из ")}{Math.max(1, Math.ceil(jobsTotal / jobsSize))}
              </span>
              <button type="button" className="btn ghost sm"
                      disabled={jobsPage >= Math.ceil(jobsTotal / jobsSize)}
                      data-testid="reports-next"
                      onClick={() => setJobsPage((p) => p + 1)}>
                {t("Вперёд")}</button>
              <label className="dim">
                {t("На странице:")}{" "}
                <select value={jobsSize} data-testid="reports-size"
                        onChange={(e) => { setJobsSize(Number(e.target.value)); setJobsPage(1); }}>
                  {USER_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          </div>
        </> },
        { key: "individual", title: t("Индивидуальные разборы"), body: <AdminIndividualReadings /> },
        { key: "notifications", title: t("Уведомления"), body: <AdminNotifications /> },
        { key: "mobile", title: t("Мобильное"), body: <AdminMobile /> },
      ]} />
    </>
  );
}
