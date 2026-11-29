// longer than this the counter is blocked or not loaded: the visit is recorded without a ClientID
export const METRIKA_WAIT_MS = 10_000;
// a return to an open tab moves the visit's last time, but not more often than this
export const METRIKA_RETURN_MS = 60_000;

// The server adds the country (docs/user-country-ip.md). ClientID stays a string: it can exceed JS number precision.
export function linkMetrikaClient(counterId: number | null): () => void {
  let active = true;
  let sentAt: number | null = null;
  let kept: string | null = null;
  const post = () => {
    sentAt = Date.now();
    void fetch("/api/auth/metrika-client", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ counter_id: counterId ?? 0, client_id: kept }),
    // an unread body leaves the request open in Chrome until the page goes away
    }).then((res) => res.text()).catch(() => { /* Аналитика не блокирует работу сайта. Следующая страница повторит отправку. */ });
  };
  const send = (clientId: string | null) => {
    if (!active || sentAt !== null) return;
    kept = clientId;
    post();
  };
  const back = () => {
    if (!active || sentAt === null || document.visibilityState !== "visible") return;
    if (Date.now() - sentAt >= METRIKA_RETURN_MS) post();
  };
  const timer = setTimeout(() => send(null), counterId ? METRIKA_WAIT_MS : 0);
  document.addEventListener("visibilitychange", back);
  if (counterId) {
    try {
      window.ym?.(counterId, "getClientID", (clientId: unknown) => {
        if (typeof clientId !== "string" || !/^[0-9]{1,64}$/.test(clientId)) return;
        clearTimeout(timer);
        send(clientId);
      });
    } catch {
      // Заблокированный счётчик не мешает входу или покупке.
    }
  }
  return () => { active = false; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
}
