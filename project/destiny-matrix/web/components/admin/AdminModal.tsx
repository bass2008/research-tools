"use client";

import { useEffect, useId, useRef, type FormEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

const FIELDS = 'button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

// the open dialogs, the top one last: Escape and Tab are its own (a visit's «Сведения» opens over the visits dialog)
const opened: symbol[] = [];

// Tab goes round inside the dialog: from the last field to the first, back from the first to the last; null — the
// browser's own step
export function trapStep<T>(fields: T[], active: T | null, frame: T, back: boolean): T | null {
  if (!fields.length) return null;
  const first = fields[0], last = fields[fields.length - 1];
  if (back && (active === first || active === frame)) return last;
  if (!back && (active === last || active === frame)) return first;
  return null;
}

export function ModalFrame({ title, titleId, testId, className, onSubmit, frame, children }: {
  title: ReactNode; titleId: string; testId: string; className: string;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void; frame?: RefObject<HTMLElement | null>; children: ReactNode;
}) {
  const props = { className, role: "dialog", "aria-modal": true, "aria-labelledby": titleId, tabIndex: -1, "data-testid": testId,
    onMouseDown: (event: MouseEvent) => event.stopPropagation() } as const;
  const body = <><h4 id={titleId}>{title}</h4>{children}</>;
  return onSubmit ? <form {...props} ref={frame as RefObject<HTMLFormElement>} onSubmit={onSubmit}>{body}</form>
    : <div {...props} ref={frame as RefObject<HTMLDivElement>}>{body}</div>;
}

export default function AdminModal({ title, testId, onClose, children, className = "modal visits-modal", onSubmit }: {
  title: ReactNode; testId: string; onClose: () => void; children: ReactNode; className?: string;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const frame = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const me = Symbol();
    opened.push(me);
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    frame.current?.focus();
    const key = (event: KeyboardEvent) => {
      const dialog = frame.current;
      if (opened[opened.length - 1] !== me || !dialog) return;
      if (event.key === "Escape") { event.stopPropagation(); close.current(); return; }
      if (event.key !== "Tab") return;
      const next = trapStep([...dialog.querySelectorAll<HTMLElement>(FIELDS)], document.activeElement as HTMLElement | null, dialog, event.shiftKey);
      if (next) { event.preventDefault(); next.focus(); }
    };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      opened.splice(opened.indexOf(me), 1);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return createPortal(
    <div className="modal-back" onMouseDown={(event) => { event.stopPropagation(); onClose(); }}>
      <ModalFrame title={title} titleId={titleId} testId={testId} className={className} onSubmit={onSubmit} frame={frame}>
        {children}
      </ModalFrame>
    </div>, document.body,
  );
}
