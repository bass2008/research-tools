import type { Link, Target } from "@/lib/today/cards";
import { escHtml } from "@/lib/today/text";

export const hrefOf = (to: Target): string =>
  to.kind === "section" ? `/report#${to.key}` : to.kind === "report" ? "/report" : to.kind === "arcanum" ? `/encyclopedia/arcanum/${to.n}`
    : to.kind === "page" ? to.path : to.kind === "jump" ? `#${to.to}` : "/today";

export const linkHTML = (l: Link, cls = ""): string =>
  `<a${cls ? ` class="${cls}"` : ""} href="${hrefOf(l.to)}"${l.to.kind === "jump" ? ` data-jump="${l.to.to}"` : ""}${l.to.kind === "pairMode" ? ' data-tomode="pair"' : ""}>${escHtml(l.label)}</a>`;

export const byId = <T extends Element = HTMLElement>(root: ShadowRoot, id: string) => root.getElementById(id) as unknown as T;

// the element under the event that matches the selector
export function hit<T extends Element = HTMLElement>(e: Event, selector: string): T | null {
  const t = e.target;
  return t instanceof Element ? t.closest<T>(selector) : null;
}

// listeners, timers and frames a widget starts; stop() undoes all of them when the widget is unmounted
export function lifecycle() {
  const undo: Array<() => void> = [];
  const timers = new Set<ReturnType<typeof setTimeout>>(), frames = new Set<number>();
  const on = <E extends Event = Event>(target: EventTarget, type: string, fn: (e: E) => void, opts?: AddEventListenerOptions) => {
    const listener = fn as unknown as EventListener;
    target.addEventListener(type, listener, opts);
    undo.push(() => target.removeEventListener(type, listener, opts));
  };
  const every = (fn: () => void, ms: number) => { const id = setInterval(fn, ms); undo.push(() => clearInterval(id)); return id; };
  const later = (fn: () => void, ms: number) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const frame = (fn: (t: number) => void) => { const id = requestAnimationFrame((t) => { frames.delete(id); fn(t); }); frames.add(id); return id; };
  const stop = () => { undo.forEach((fn) => fn()); timers.forEach(clearTimeout); frames.forEach(cancelAnimationFrame); };
  return { on, every, later, frame, stop };
}
