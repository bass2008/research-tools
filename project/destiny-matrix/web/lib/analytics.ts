// Цели внешней Метрики. Дата рождения в параметры не попадает никогда: разрешены только
// код тарифа, раздел и год-десятилетие — ничего, по чему восстанавливается дата.
export type Goal = "calc" | "buy_click" | "pay_open" | "tariff_select" | "purchase"
  | "pdf_click" | "pair_calc" | "individual_click" | "individual_example" | "individual_date"
  | "individual_order_view" | "individual_set" | "individual_order_submit" | "individual_year_date" | "individual_year_order"
  | "individual_report_more" | "individual_report_order" | "share_open" | "share_send";

export interface GoalParams {
  tariff?: string;
  section?: string;
  place?: string;
  decade?: number;
  example?: string;
  count?: number;
  network?: string;
}

declare global {
  interface Window {
    ym?: (id: number, action: string, ...rest: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

const FORBIDDEN = /(birth|date|дата|day|month|year|dob)/i;

// Осознанное исключение из SettingManager: Next.js подставляет публичный id в browser bundle
// во время сборки. Прямое имя переменной также проверяет production build gate.
const METRIKA_ID = Number(process.env.NEXT_PUBLIC_METRIKA_ID) || 0;

function clean(params?: GoalParams): Record<string, unknown> | undefined {
  if (!params) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    if (FORBIDDEN.test(k)) continue;
    if (typeof v === "string" && /\d{4}-\d{2}-\d{2}/.test(v)) continue;
    out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export function metrikaId(site?: { metrikaId?: number }): number {
  // SSR and hydration receive the same Host profile. Event helpers use the counter
  // stamped into that document; switching the interface language never changes it.
  if (site) return site.metrikaId ?? 0;
  if (typeof document !== "undefined") {
    const value = document.documentElement.getAttribute("data-metrika-id");
    if (value !== null) return Number(value) || 0;
  }
  return METRIKA_ID;
}

export function track(goal: Goal, params?: GoalParams): void {
  if (typeof window === "undefined") return;
  const payload = clean(params);
  const id = metrikaId();
  try {
    if (id && window.ym) window.ym(id, "reachGoal", goal, payload);
  } catch {
    /* quiet: счётчик не должен ломать страницу */
  }
  (window.dataLayer = window.dataLayer ?? []).push(
    payload ? { event: goal, ...payload } : { event: goal },
  );
}

const trackedPurchases = new Set<string>();

/** Один платёж не становится новой покупкой при обновлении чека.
 * Номер хранится только в браузере, в параметры Метрики не передаётся. */
export function trackPurchase(paymentId: string, params?: GoalParams): void {
  if (typeof window === "undefined" || !paymentId) return;
  const key = `destiny.purchase:${metrikaId()}:${paymentId}`;
  if (trackedPurchases.has(key)) return;
  try {
    if (localStorage.getItem(key)) return;
  } catch {
    // При запрете хранилища защита от повторных эффектов остаётся в памяти.
  }
  track("purchase", params);
  trackedPurchases.add(key);
  try {
    localStorage.setItem(key, "1");
  } catch {
    // Аналитика не должна мешать открытию оплаченного разбора.
  }
}

/** Отметка присутствия: продлевает время визита, не считаясь просмотром страницы. */
export function alive(seconds: number): void {
  if (typeof window === "undefined") return;
  const id = metrikaId();
  try {
    if (id && window.ym) window.ym(id, "params", { alive: seconds });
  } catch {
    /* quiet: см. выше */
  }
}

export function notBounce(): void {
  if (typeof window === "undefined") return;
  const id = metrikaId();
  try {
    if (id && window.ym) window.ym(id, "notBounce");
  } catch {
    /* quiet: см. выше */
  }
}
