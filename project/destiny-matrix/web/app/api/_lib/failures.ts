// The BFF answered 502 because the API did not: the reason stays in the web container's log (journald)
export function upstreamFailure(where: string, method: string, path: string, started: number, error: unknown): void {
  const name = error instanceof Error ? error.name : typeof error;
  const cause = error instanceof Error && error.cause && typeof error.cause === "object"
    ? (error.cause as { code?: unknown }).code : undefined;
  const place = path.replace(/[?#].*$/, "").replace(/\/[^/]*\d[^/]*(?=\/|$)/g, "/:id");
  console.error(`[bff] ${where}: API не ответил на ${method} ${place} за ${Date.now() - started} мс: ${name}${cause ? ` ${String(cause)}` : ""}`);
}

export function upstreamRefused(where: string, method: string, path: string, status: number, note?: string): void {
  const place = path.replace(/[?#].*$/, "").replace(/\/[^/]*\d[^/]*(?=\/|$)/g, "/:id");
  console.error(`[bff] ${where}: API ответил ${status}${note ? ` (${note})` : ""} на ${method} ${place}`);
}
