"use client";

import { useAdminLocale } from "./useAdminLocale";

// Действия над строкой таблицы списком, а не рядом кнопок: в строке каждая новая кнопка съедает
// колонку с данными.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type MenuAction = { label: string; testId: string; onSelect: () => void };

export function Popover({ busy, testId, label, title, className, role = "dialog", children }: {
  busy?: boolean;
  testId: string;
  label: ReactNode;
  title?: string;
  className?: string;
  role?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  // Координаты меню считаем от кнопки: список живёт в body, потому что обёртка таблицы прокручивает
  // содержимое, и внутри неё выпадашка обрезалась нижней границей — её просто не было видно.
  const [at, setAt] = useState<{ top: number; left?: number; right?: number } | null>(null);
  // Кнопка в левой половине экрана — меню от её левого края, иначе от правого. Только от правого
  // оно на телефоне уходило за левый край в карточке пользователя, где кнопка стоит слева.
  const menu = useRef<HTMLDivElement>(null);
  const place = (rect: DOMRect) => {
    // no room under a button at the window's bottom edge: the list opens above it, or its lower items are off screen
    const height = menu.current?.offsetHeight ?? 0;
    const above = rect.top - 4 - height;
    const top = rect.bottom + 4 + height > window.innerHeight && above >= 0 ? above : rect.bottom + 4;
    return rect.left + rect.width / 2 < window.innerWidth / 2
      ? { top, left: rect.left }
      : { top, right: window.innerWidth - rect.right };
  };
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // the list's height is known only once it is drawn: placed again before the browser paints it
  useLayoutEffect(() => {
    const rect = open ? trigger.current?.getBoundingClientRect() : null;
    if (rect) setAt(place(rect));
  }, [open]);

  // Клик мимо закрывает меню: без этого открытых списков в таблице набирается сколько угодно.
  // Меню вынесено в body, поэтому «мимо» — это мимо и кнопки, и самого списка.
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      const target = event.target as Node;
      if (trigger.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.(".actions-menu")) return;
      setOpen(false);
    };
    // При прокрутке меню обязано ехать за кнопкой: оно в body и позиционируется от окна.
    // Закрывать по scroll нельзя — таблица прокручивается от самого клика, и меню закрывалось
    // в тот же миг, в который открылось.
    const follow = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (rect) setAt(place(rect));
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={className ?? "btn ghost sm"}
        data-testid={testId}
        ref={trigger}
        aria-expanded={open}
        aria-label={title}
        disabled={busy}
        onClick={() => {
          const rect = trigger.current?.getBoundingClientRect();
          if (rect) setAt(place(rect));
          setOpen((was) => !was);
        }}
      >
        {label}</button>
      {open && mounted && at ? createPortal(
        <div className="actions-menu" role={role} style={at} ref={menu} data-testid={`${testId}-popover`}>
          {children(() => setOpen(false))}
        </div>,
        document.body,
      ) : null}
    </>
  );
}

export default function ActionsMenu({ actions, busy, testId, label, className }: {
  actions: MenuAction[];
  busy?: boolean;
  testId: string;
  label?: string;
  className?: string;
}) {
  const { t } = useAdminLocale();
  return <Popover busy={busy} testId={testId} className={className} label={label ?? t("Действия ▾")} role="menu">
    {(close) => actions.map((action) => (
      <button key={action.testId} type="button" role="menuitem" data-testid={action.testId}
              onClick={() => { close(); action.onSelect(); }}>
        {action.label}</button>
    ))}
  </Popover>;
}
