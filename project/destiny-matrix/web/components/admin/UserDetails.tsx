"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ApiError, type AdminUser, type AdminUserDetails } from "@/lib/api";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";

const OPERATIONS: Record<string, string> = { change_email: "смена почты", verify_email: "подтверждение почты", deletion: "удаление" };
const STATUSES: Record<string, string> = { pending: "в работе", review: "на проверке", done: "готов" };

/** «Сведения»: the fields of the account the users table has no room for. */
export default function UserDetails({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const { t, api, when } = useAdminLocale();
  const [data, setData] = useState<AdminUserDetails | null>(null);
  const [error, setError] = useAdminMessage();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();

  useEffect(() => {
    let active = true;
    void api.admin.details(user.id).then((result) => { if (active) setData(result); })
      .catch((err) => { if (active) setError(err instanceof ApiError ? err : "Не удалось загрузить сведения."); });
    return () => { active = false; };
  }, [api, user.id]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close.current(); };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const yes = (at: string | null, no: string) => at ? t("да, {0}", when(at)) : no;
  const rows = (d: AdminUserDetails): [string, [string, ReactNode][]][] => [
    [t("Аккаунт"), [
      [t("Почта подтверждена"), yes(d.account.email_verified_at, t("не подтверждена"))],
      [t("Пароль"), d.account.has_password ? t("есть") : t("нет — входит по ссылке из письма или через Google")],
      [t("Google"), d.account.google_linked_at ? t("привязан {0}", when(d.account.google_linked_at)) : t("не привязан")],
      [t("Создан при оплате"), yes(d.account.checkout_pending_at, t("не при оплате"))],
      [t("Ждёт первой оплаты"), d.account.checkout_pending ? t("да — вход закрыт, пока не оплатит или не подтвердит почту") : t("не ждёт")],
      [t("Сбросов входа"), d.account.auth_version],
      [t("Удаление"), d.account.deleted_at ? t("удалён {0}", when(d.account.deleted_at))
        : d.account.deletion_requested_at ? t("запрошено {0} ({1}, {2})", when(d.account.deletion_requested_at),
          d.account.deletion_locale ?? "—", d.account.deletion_origin ?? "—") : t("не запрошено")],
    ]],
    [t("Разборы и кабинет"), [
      [t("Сохранено разборов"), t("личных {0}, пар {1}", d.content.readings.personal ?? 0, d.content.readings.pair ?? 0)],
      [t("Близких в «Сегодня»"), d.content.today_people],
      [t("Непрочитанных уведомлений"), d.content.unread_notifications],
      [t("Незавершённые операции"), d.content.pending_operations.length
        ? d.content.pending_operations.map((op) => t(OPERATIONS[op] ?? op)).join(", ") : t("нет")],
    ]],
    [t("Деньги"), [
      [t("Оплаченных заказов"), d.money.paid ? t("{0}: первый {1}, последний {2}", d.money.paid, when(d.money.first_paid_at!), when(d.money.last_paid_at!)) : "0"],
      [t("Неоплаченных попыток"), d.money.unpaid],
      [t("Возвратов"), d.money.refunded],
      [t("Индивидуальных оплачено"), Object.keys(d.money.individual_statuses).length
        ? `${d.money.individual_paid} (${Object.entries(d.money.individual_statuses).map(([s, n]) => `${t(STATUSES[s] ?? s)}: ${n}`).join(", ")})`
        : d.money.individual_paid],
      [t("Скидка на индивидуальный"), t("дат {0}, пар {1}", d.money.discounted.personal, d.money.discounted.pair)],
    ]],
    [t("Визиты"), [
      [t("ClientID Метрики"), d.visits.clients],
      [t("Сайты"), d.visits.sites.length ? d.visits.sites.join(", ") : "—"],
      [t("Страны"), d.visits.countries.length ? d.visits.countries.join(", ") : "—"],
      [t("Версии приложения"), d.visits.app_versions?.length ? d.visits.app_versions.join(", ") : "—"],
    ]],
  ];

  return createPortal(
    <div className="modal-back" onMouseDown={() => onClose()}>
      <div className="modal visits-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}
        tabIndex={-1} ref={dialog} data-testid="user-details-dialog" onMouseDown={(event) => event.stopPropagation()}>
        <h4 id={titleId}>{t("Сведения: {0}", user.email)}</h4>
        {error ? <p className="err" role="alert">{error}</p> : data === null ? <p role="status">{t("Загрузка…")}</p>
          : <div className="visits-scroll"><table className="admin-table details-table"><tbody>
            {rows(data).map(([group, items]) => [
              <tr key={group}><th colSpan={2}>{group}</th></tr>,
              ...items.map(([label, value]) => <tr key={`${group}:${label}`}><td>{label}</td><td>{value}</td></tr>),
            ])}
          </tbody></table></div>}
        <button type="button" className="btn ghost sm" onClick={onClose}>{t("Закрыть")}</button>
      </div>
    </div>, document.body,
  );
}
