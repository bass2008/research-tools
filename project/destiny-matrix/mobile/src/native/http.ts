import type { Lang } from '@/lib/i18n/hosts';

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: unknown) { super(message); }
}
export type Guard<T> = (data: unknown) => data is T;
export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export interface Connection { base: string; locale: Lang; token?: string; basic?: string }
export async function request<T>(connection: Connection, path: string, guard: Guard<T>, options: {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; timeout?: number; signal?: AbortSignal; anonymous?: boolean;
} = {}): Promise<T> {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid API path');
  const abort = new AbortController();
  const cancel = () => abort.abort();
  options.signal?.addEventListener('abort', cancel);
  if (options.signal?.aborted) abort.abort();
  let late = false;
  const timer = setTimeout(() => { late = true; cancel(); }, options.timeout ?? 20000);
  const method = options.method ?? 'GET';
  // the security log tells the app from the site (web/app/api/_lib/upstream.ts requestClient)
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': connection.locale, 'X-Arcana-Client': 'mobile' };
  if (connection.token && !options.anonymous) headers['X-Arcana-Session'] = connection.token;
  if (connection.basic) headers.Authorization = `Basic ${connection.basic}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    const response = await fetch(`${connection.base}/api${path}`, { headers, credentials: 'omit',
      method, body: options.body === undefined ? undefined : JSON.stringify(options.body), signal: abort.signal });
    const raw = await response.text();
    let data: unknown;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (!response.ok) {
      const detail = record(data) && typeof data.detail === 'string' ? data.detail :
        connection.locale === 'ru' ? `Сервер ответил ${response.status}` : `Server returned ${response.status}`;
      if (response.status >= 500) reportRequest('Server', method, path, response.status);
      // our API answers its refusals in JSON: a bare 4xx page is a proxy or a route that went wrong (as the site reports)
      else if (raw && data === null) reportRequest('Format', method, path, response.status);
      throw new ApiError(response.status, detail, data);
    }
    if (!guard(data)) {
      reportRequest('Format', method, path);
      throw new ApiError(502, connection.locale === 'ru'
        ? 'Не удалось прочитать ответ. Обновите приложение или повторите позже.'
        : 'Unable to read the response. Update the app or try again later.');
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // the caller's own abort (a screen closed) is no failure; our timer is: the server took too long
    if (late) {
      reportRequest('Timeout', method, path);
      throw new ApiError(0, lateText(connection.locale));
    }
    if (!options.signal?.aborted) reportRequest('Network', method, path);
    throw new ApiError(0, offlineText(connection.locale));
  } finally { clearTimeout(timer); options.signal?.removeEventListener('abort', cancel); }
}

// birth dates and ids live in paths: a segment with a digit or a long one is replaced
export const pathTemplate = (path: string) => path.replace(/[?#].*$/, '').split('/')
  .map(part => /\d/.test(part) || part.length > 24 ? ':id' : part.toLowerCase()).join('/');

function reportRequest(kind: 'Server' | 'Format' | 'Timeout' | 'Network', method: string, path: string, status?: number) {
  try {
    // lazy: the error SDK must not load with every module that only asks the server
    const { reportError } = require('./errors') as typeof import('./errors');
    reportError(new Error(`ArcanaRequest${kind} ${method.toLowerCase()} ${pathTemplate(path)}${status ? ` ${status}` : ''}`), `request_${kind.toLowerCase()}`);
  } catch { /* quiet: a report must never break the request's own error */ }
}
export const isRecord = record;
export const offlineText = (locale: string) => locale === 'ru'
  ? 'Нет связи с сервером. Проверьте интернет и повторите.' : 'Cannot reach the server. Check your connection and retry.';
export const lateText = (locale: string) => locale === 'ru'
  ? 'Сервер не ответил вовремя. Повторите через минуту.' : 'The server did not answer in time. Try again in a minute.';
export const isEmpty = (data: unknown): data is null => data === null;
