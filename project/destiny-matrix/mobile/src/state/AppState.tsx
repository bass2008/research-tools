import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DeviceStorageError, report } from '../native/report';
import * as SecureStore from 'expo-secure-store';
import type { Lang } from '@/lib/i18n/hosts';
import { config } from '../native/config';
import { basicFor, isStand } from '../native/stands';
import { clearPrivateCache, revokePrivateAccess } from '../native/cache';
import { ApiError, request, type Guard, type Connection } from '../native/http';
import { isSession, type Session } from '../native/contracts';

type Options = Parameters<typeof request>[3];
interface State {
  locale: Lang; setLocale: (locale: Lang) => void; localeChosen: boolean;
  session: Session | null; authenticate: (session: Session) => Promise<void>; logout: () => Promise<void>;
  base: string; setBase: (base: string) => Promise<void>; ready: boolean; storageError: string; retryStorage: () => void;
  /** the server ended the session (401): the sign-in screen says why the person is signed out */
  expired: boolean;
  connection: Connection; version: number;
  invalidateAccess: (readingId?: number | null) => void;
  api: <T>(path: string, guard: Guard<T>, options?: Options) => Promise<T>;
  t: (ru: string, en: string) => string;
}
export { DeviceStorageError };
const Context = createContext<State | null>(null);
export function AppProvider({ children }: { children: ReactNode }) {
  const [locale, changeLocale] = useState<Lang>('ru');
  // a fresh install asks for the language first; a link's language or Settings count as the choice too
  const [localeChosen, setLocaleChosen] = useState(false);
  const [session, changeSession] = useState<Session | null>(null);
  const [base, changeBase] = useState(config.apiBase);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [storageAttempt, setStorageAttempt] = useState(0);
  const [expired, setExpired] = useState(false);
  const [version, setVersion] = useState(0);
  const epoch = useRef(0);
  const sessionRef = useRef(session);
  useLayoutEffect(() => { sessionRef.current = session; }, [session]);
  const queue = useRef(Promise.resolve());
  const persist = useCallback((operation: () => Promise<void>) => {
    queue.current = queue.current.catch(() => { /* quiet: the caller gets the operation's own error */ }).then(operation);
    return queue.current;
  }, []);
  useEffect(() => {
    let live = true;
    void Promise.all([SecureStore.getItemAsync('arcana.locale'), SecureStore.getItemAsync('arcana.session'),
      SecureStore.getItemAsync('arcana.base')]).then(([l, s, b]) => {
      if (!live) return;
      if (l === 'ru' || l === 'en') { changeLocale(l); setLocaleChosen(true); }
      if (b && isStand(b)) changeBase(b);
      if (s) { try { const value: unknown = JSON.parse(s); if (isSession(value)) changeSession(value); } catch { /* quiet: a damaged stored session signs out */ } }
    }).catch(() => {
      report('StorageFailed', 'startup', 'storage');
      if (live) setStorageError('Не удалось открыть защищённое хранилище / Secure storage unavailable');
    }).finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [storageAttempt]);
  const retryStorage = useCallback(() => { setStorageError(''); setStorageAttempt(n => n + 1); }, []);
  const logout = useCallback(async () => {
    epoch.current++;
    sessionRef.current = null; changeSession(null); setVersion(v => v + 1);
    try { clearPrivateCache(); } catch {
      report('StorageFailed', 'clear_cache', 'storage');
      setStorageError('Не удалось очистить файлы. Очистите данные приложения / Clear app storage to remove cached files');
    }
    await persist(() => SecureStore.deleteItemAsync('arcana.session'));
  }, [persist]);
  const authenticate = useCallback(async (next: Session) => {
    epoch.current++;
    const start = epoch.current;
    if (sessionRef.current?.user.id !== next.user.id || next.deletion) clearPrivateCache();
    // the server has signed the person in: a phone that cannot keep the session must not show the raw Keystore text
    try { await persist(() => SecureStore.setItemAsync('arcana.session', JSON.stringify(next))); }
    catch {
      report('StorageFailed', 'session', 'storage');
      throw new DeviceStorageError(locale === 'ru' ? 'Не удалось сохранить вход на телефоне. Повторите или перезапустите приложение.'
        : 'The phone could not keep the sign-in. Try again or restart the app.');
    }
    setExpired(false);
    if (start !== epoch.current) return;
    sessionRef.current = next; changeSession(next); setVersion(v => v + 1);
  }, [persist]);
  const setLocale = useCallback((next: Lang) => {
    changeLocale(next); setLocaleChosen(true);
    // the language is applied already: a failure to keep it for the next launch is no reason to stop the app
    void persist(() => SecureStore.setItemAsync('arcana.locale', next)).catch(() => report('StorageFailed', 'locale', 'storage'));
  }, [persist]);
  const setBase = useCallback(async (next: string) => {
    if (!isStand(next)) return;
    const url = new URL(next);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Введите адрес сервера / Enter the server origin');
    await logout(); await persist(() => SecureStore.setItemAsync('arcana.base', url.origin)); changeBase(url.origin);
  }, [logout, persist]);
  const connection = useMemo(() => ({ base, locale, token: session?.token,
    basic: basicFor(base) }), [base, locale, session?.token]);
  const invalidateAccess = useCallback((readingId?: number | null) => {
    if (readingId !== undefined && sessionRef.current) revokePrivateAccess(sessionRef.current.user.id, readingId);
    setVersion(v => v + 1);
  }, []);
  const api = useCallback(async <T,>(path: string, guard: Guard<T>, options?: Options) => {
    const start = epoch.current;
    try {
      const result = await request(connection, path, guard, options);
      if (start !== epoch.current) throw new ApiError(409, connection.locale === 'ru' ? 'Аккаунт изменился. Повторите действие.' : 'The account changed. Please retry.');
      return result;
    }
    catch (e) {
      if (e instanceof ApiError && e.status === 401 && !options?.anonymous && connection.token && start === epoch.current && sessionRef.current?.token === connection.token) {
        await logout();
        setExpired(true);
      }
      throw e;
    }
  }, [connection, logout]);
  const value = useMemo(() => ({ locale, setLocale, localeChosen, session, authenticate, logout, base, setBase, ready,
    storageError, retryStorage, expired, connection, api, version, invalidateAccess, t: (ru: string, en: string) => locale === 'ru' ? ru : en,
  }), [locale, setLocale, localeChosen, session, authenticate, logout, base, setBase, ready, storageError, retryStorage, expired, connection, api, version, invalidateAccess]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useApp() { const state = useContext(Context); if (!state) throw new Error('AppProvider missing'); return state; }
