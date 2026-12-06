"use client";

import { useAdminLocale, useAdminMessage } from "./useAdminLocale";

// Журнал безопасности: попытки входа/регистрации/сброса. Отдельно от прочих таблиц админки —
// растёт на каждую попытку, поэтому с фильтром по исходу и постраничной подгрузкой.
import { useEffect, useState } from "react";

import { ApiError, type AuditCategory, type SecurityAuditRow } from "@/lib/api";
import ShortEmail from "./ShortEmail";

export const ACTION: Record<string, string> = { login: "вход", mail_login: "вход по ссылке из письма", register: "регистрация", reset: "сброс пароля",
                                        impersonate: "имперсонированный вход", vk_login: "вход через VK ID",
                                        vk_register: "регистрация через VK ID", vk_link: "привязка VK ID", vk_unlink: "отвязка VK ID",
                                        google_login: "вход через Google", google_register: "регистрация через Google",
                                        google_link: "привязка Google", google_unlink: "отвязка Google",
                                        password_change: "смена пароля", email_verify: "подтверждение почты", email_change: "смена почты",
                                        account_delete: "запрос удаления аккаунта", account_restore: "восстановление аккаунта",
                                        account_purge: "удаление аккаунта" };
const SOURCE: Record<string, string> = { site: "сайт", mobile: "приложение" };
const OUTCOME: Record<string, string> = { success: "успех", failed: "отказ", throttled: "лимит", pending: "ждёт письма" };

// Отбора «Отсечённые лимитом» здесь нет: такой исход продукт не записывает, и отбор всегда
// показывал «Событий нет». Как только он появится в журнале, вернуть строку сюда.
const TABS: { key: AuditCategory; label: string }[] = [
  { key: "all", label: "Все" },
  { key: "success", label: "Успешные" },
  { key: "failed", label: "Неуспешные" },
];

const SIZES = [10, 25, 50, 100];

export default function AdminSecurityAudit() {
  const { t, api, day, time } = useAdminLocale();
  const when = (iso: string) => `${day(iso)} ${time(iso)}`;
  const [rows, setRows] = useState<SecurityAuditRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [category, setCategory] = useState<AuditCategory>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [error, setError] = useAdminMessage();
  const [clearing, setClearing] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setRows(null);
    api.admin
      .securityAudit(category, page, pageSize)
      .then((res) => {
        if (!alive) return;
        // прошлый отказ гасим: панель оставалась с надписью «Сервер не отвечает» после того,
        // как данные уже пришли, — подпись обновлялась, а таблица нет
        setError(null);
        setRows(res.items);
        setTotal(res.total);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err : "Журнал недоступен.");
      });
    return () => {
      alive = false;
    };
  }, [category, page, pageSize, reload, api]);

  const pages = Math.max(1, Math.ceil(total / pageSize));

  const pick = (c: AuditCategory) => {
    setCategory(c);
    setPage(1);
  };

  // Журнал растёт на каждую попытку входа, и после разбора перебора старые записи мешают
  // видеть новые. Спрашиваем подтверждение: восстановить удалённое нечем.
  const clear = () => {
    if (!window.confirm(t("Удалить все записи журнала ({0})? Отменить будет нельзя.", total))) return;
    setClearing(true);
    api.admin
      .clearSecurityAudit()
      .then(() => {
        setPage(1);
        setReload((n) => n + 1);
      })
      .catch((err) => setError(err instanceof ApiError ? err : "Очистить не вышло."))
      .finally(() => setClearing(false));
  };

  return (
    <div className="panel section-gap">
      <h3>{t("Журнал безопасности")}</h3>
      <div className="cap">
        {t("Попытки входа, регистрации и сброса пароля: успешные и неуспешные")}{/* сервер считает total уже по фильтру: «всего» читалось как размер всего журнала */}
        {rows ? `${category === "all" ? t(" · всего ") : t(" · в этом отборе ")}${total}` : ""}
      </div>

      <div
        // это фильтр, а не вкладки: внутри tablist ожидаются role="tab" с aria-selected,
        // а здесь кнопки-переключатели — договор не совпадал
        role="group"
        aria-label={t("Фильтр журнала безопасности")}
        data-testid="audit-tabs"
        style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0" }}
      >
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`btn sm${category === tab.key ? "" : " ghost"}`}
            aria-pressed={category === tab.key}
            data-testid={`audit-tab-${tab.key}`}
            onClick={() => pick(tab.key)}
          >
            {t(tab.label)}
          </button>
        ))}
        {/* очистка стоит в том же ряду, что и отбор: обе кнопки про одну таблицу */}
        <button
          type="button"
          className="btn sm ghost"
          data-testid="audit-clear"
          onClick={clear}
          disabled={clearing || !total}
          style={{ marginLeft: "auto" }}
        >
          {clearing ? t("Чистим…") : t("Очистить")}
        </button>
      </div>

      {error ? (
        <p className="err" role="status">
          {error}
        </p>
      ) : (
        <>
          <div className="tablewrap">
            <table className="admtable" data-testid="admin-security-audit">
              <thead>
                <tr>
                  <th>{t("Когда")}</th>
                  <th>{t("Событие")}</th>
                  <th>{t("Исход")}</th>
                  <th>{t("Почта")}</th>
                  <th>{t("Источник")}</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {rows === null ? (
                  <tr>
                    <td colSpan={6} className="skeleton">
                      {t("Загружаем…")}</td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="dim">
                      {t("Событий нет.")}</td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} data-testid="audit-row" data-outcome={r.outcome}>
                      <td className="small">{when(r.at)}</td>
                      <td data-testid="audit-action">{t(ACTION[r.action] ?? r.action)}</td>
                      <td>{t(OUTCOME[r.outcome] ?? r.outcome)}</td>
                      <td><ShortEmail email={r.email} /></td>
                      <td data-testid="audit-source">{r.source ? t(SOURCE[r.source] ?? r.source) : "—"}</td>
                      <td className="small">{r.ip ?? "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div
            data-testid="audit-pager"
            style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}
          >
            <button
              type="button"
              className="btn ghost sm"
              disabled={page <= 1}
              data-testid="audit-prev"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {t("Назад")}</button>
            <span className="dim">
              {t("Стр. ")}{page} {t(" из ")}{pages}
            </span>
            <button
              type="button"
              className="btn ghost sm"
              disabled={page >= pages}
              data-testid="audit-next"
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
            >
              {t("Вперёд")}</button>
            <label className="dim">
              {t("На странице:")}{" "}
              <select
                value={pageSize}
                data-testid="audit-size"
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
              >
                {SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
    </div>
  );
}
