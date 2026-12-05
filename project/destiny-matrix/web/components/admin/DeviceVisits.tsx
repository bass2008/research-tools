"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ApiError, type AdminAppLaunchRow } from "@/lib/api";
import { AppVisitCells, AppVisitHead } from "./UserVisits";
import { useAdminLocale, useAdminMessage } from "./useAdminLocale";

export default function DeviceVisits({ device, onClose }: { device: string; onClose: () => void }) {
  const { t, api } = useAdminLocale();
  const [data, setData] = useState<{ items: AdminAppLaunchRow[]; total: number } | null>(null);
  const [error, setError] = useAdminMessage();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();

  useEffect(() => {
    let live = true;
    void api.admin.deviceVisits(device).then((result) => { if (live) setData(result); })
      .catch((err) => { if (live) setError(err instanceof ApiError ? err : "Не удалось загрузить визиты."); });
    return () => { live = false; };
  }, [api, device, setError]);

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

  return createPortal(
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal visits-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={dialog}
        data-testid="device-visits-dialog" onMouseDown={(event) => event.stopPropagation()}>
        <h4 id={titleId}>{t("Все визиты")}</h4>
        <div className="cap"><code>{device}</code></div>
        {error ? <p className="err" role="alert">{error}</p> : null}
        {!data ? (error ? null : <p role="status">{t("Загрузка…")}</p>)
          : <div className="visits-scroll"><table className="admin-table" data-testid="device-visits">
            <thead><tr><th>{t("Логин")}</th><AppVisitHead grouped={false} device={false} /></tr></thead>
            <tbody>{data.items.map((item) => <tr key={item.id}>
              <td>{item.user ? <>#{item.user.id}<br />{item.user.email}</> : <span className="muted">{t("без входа")}</span>}</td>
              <AppVisitCells item={item} user={item.user} device={false} /></tr>)}</tbody>
          </table></div>}
        {data && data.total > data.items.length
          ? <p className="cap">{t("Показаны последние {0} из {1}.", String(data.items.length), String(data.total))}</p> : null}
        <button type="button" className="btn ghost sm" onClick={onClose}>{t("Закрыть")}</button>
      </div>
    </div>, document.body,
  );
}
