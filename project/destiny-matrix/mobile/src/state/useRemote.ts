import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ApiError, type Guard } from '../native/http';
import { cacheGeneration, dropCache, readCache, writeCache, type Grant } from '../native/cache';
import { useApp } from './AppState';
import { usePerfState } from '../perf/PerformanceLogger';

interface RemoteState<T> {
  key: string; data?: T; error?: string; gone?: boolean; loading: boolean; offline: boolean;
  grant?: Grant; generation?: number; json?: string;
}
function grantValid(grant: Grant | undefined, userId: number | undefined) {
  return !grant || grant.userId === userId && (grant.until === null || Date.parse(grant.until) > Date.now());
}
const sameGrant = (x?: Grant, y?: Grant) => x === y || !!x && !!y && x.userId === y.userId && x.until === y.until && x.readingId === y.readingId;
function currentState<T>(state: RemoteState<T>, key: string, userId: number | undefined, scoped: boolean) {
  return state.key === key && (!(scoped || state.grant) || state.generation === cacheGeneration()) && grantValid(state.grant, userId);
}

export interface RemoteOptions<T> {
  private?: boolean;
  grant?: (value: T) => Grant | undefined;
  load?: () => Promise<T>;
  cache?: boolean;
  accountScoped?: boolean;
}
type App = ReturnType<typeof useApp>;
export const remoteKey = (app: Pick<App, 'base' | 'locale' | 'session'>, path: string | null, options: Pick<RemoteOptions<unknown>, 'private' | 'accountScoped'>) =>
  JSON.stringify([1, app.base, app.locale, path, options.private || options.accountScoped ? app.session?.user.id ?? null : 'public']);
const grantOf = <T,>(options: RemoteOptions<T>, value: T, userId: number | undefined) =>
  options.grant?.(value) ?? (options.private && userId ? { userId, until: null } : undefined);

// The last answer per key, per app state like the shared requests below. A screen opened again starts from it: loading,
// then the device copy, then the same answer from the server re-rendered the whole cabinet three times during its slide.
const memories = new WeakMap<object, Map<string, { data: unknown; grant?: Grant; generation: number; json: string }>>();
function memoryOf(app: object) {
  const memory = memories.get(app) ?? new Map<string, { data: unknown; grant?: Grant; generation: number; json: string }>();
  memories.set(app, memory);
  return memory;
}
function remembered<T>(app: object, key: string): RemoteState<T> | undefined {
  const memory = memoryOf(app), hit = memory.get(key);
  if (!hit) return undefined;
  if (hit.generation !== cacheGeneration()) { memory.delete(key); return undefined; }
  return { key, data: hit.data as T, grant: hit.grant, generation: hit.generation, json: hit.json, loading: false, offline: false };
}

// Fetches what a screen will ask for and stores it under the screen's own key (state/Prefetch.tsx)
export async function warm<T>(app: App, path: string, guard: Guard<T>, options: RemoteOptions<T> = {}): Promise<T | null> {
  const generation = cacheGeneration();
  const value = await (options.load ? options.load() : app.api(path, guard));
  if (!guard(value)) return null;
  const key = remoteKey(app, path, options), grant = grantOf(options, value, app.session?.user.id);
  if (generation === cacheGeneration()) memoryOf(app).set(key, { data: value, grant, generation, json: JSON.stringify(value) });
  if (options.cache !== false) await writeCache(key, value, grant, generation);
  return value;
}

// Swiping between tabs refetched every list of the tab shown, the same list once per component asking for it: dozens of
// requests and re-renders landing on the swipe animation. A shown tab refreshes only data older than half a minute or
// changed since (someone reloaded after an action), and identical loads started together share one request.
const FRESH = 30000;
let changes = 0;
// per app state: a sign-in, a stand switch or a rights change gives a new one, and nothing is shared across it
const inflight = new WeakMap<object, Map<string, { at: number; job: Promise<unknown> }>>();
function shared<T>(app: object, key: string, start: () => Promise<T>): Promise<T> {
  const jobs = inflight.get(app) ?? new Map<string, { at: number; job: Promise<unknown> }>();
  inflight.set(app, jobs);
  const hit = jobs.get(key);
  if (hit && Date.now() - hit.at < 2000) return hit.job as Promise<T>;
  const job = start();
  jobs.set(key, { at: Date.now(), job });
  job.then(() => {}, () => {}).finally(() => { if (jobs.get(key)?.job === job) jobs.delete(key); });
  return job;
}

export function useRemote<T>(path: string | null, guard: Guard<T>, options: RemoteOptions<T> = {}) {
  const app = useApp();
  const key = remoteKey(app, path, options);
  const [state, setState] = useState<RemoteState<T>>(() => remembered<T>(app, key) ?? { key, loading: true, offline: false });
  usePerfState(`remote ${path}`, state);
  const started = useRef({ at: 0, changes: 0 });
  // a request starts without a state change of its own: a re-render for nothing redrew every chart of the screen
  const ask = useRef<(force: boolean) => void>(() => {});
  // an explicit reload follows an action: it always asks the server and tells the other screens their copy is old
  const reload = useCallback(() => { changes += 1; ask.current(true); }, []);
  // asks the server again without calling everyone else's copy old (the bell's count on each tab press)
  const recheck = useCallback(() => { ask.current(true); }, []);
  const refresh = useCallback(() => {
    const last = started.current;
    if (last.at && (Date.now() - last.at >= FRESH || last.changes !== changes)) ask.current(false);
  }, []);
  const refs = useRef({ app, guard, options });
  const shown = useRef(false);
  useLayoutEffect(() => {
    refs.current = { app, guard, options };
    shown.current = currentState(state, key, app.session?.user.id, !!(options.private || options.accountScoped)) && state.data !== undefined;
  });
  useFocusEffect(useCallback(() => {
    refresh();
    const subscription = AppState.addEventListener('change', next => { if (next === 'active') refresh(); });
    // Recheck a subscription even when the user keeps the reader open across its expiry.
    const timer = setInterval(refresh, 60000);
    return () => { subscription.remove(); clearInterval(timer); };
  }, [refresh]));
  useEffect(() => {
    if (state.key !== key || !state.grant?.until) return;
    const remaining = Date.parse(state.grant.until) - Date.now();
    if (!(remaining > 0)) return;
    // Expire visible text at the known deadline, including while a refresh hangs.
    const timer = setTimeout(reload, Math.min(remaining, 2147483647));
    return () => clearTimeout(timer);
  }, [key, state.key, state.grant?.until, reload]);
  useEffect(() => {
    let alive = true, latest = 0;
    ask.current = (force: boolean) => {
      const { app: current, guard: validate, options: opt } = refs.current;
      if (!path || !current.ready || (opt.private && (!current.session || current.session.deletion))) {
        return;
      }
      const id = ++latest;
      const live = () => alive && id === latest;
      const userId = current.session?.user.id;
      const generation = cacheGeneration();
      const scoped = !!(opt.private || opt.accountScoped);
      const grantFor = (value: T) => grantOf(opt, value, userId);
      void (async () => {
        await Promise.resolve();
        if (!live()) return;
        setState(previous => currentState(previous, key, userId, scoped) && previous.data !== undefined
          ? previous.error === undefined && !previous.loading ? previous : { ...previous, error: undefined, loading: false }
          : remembered<T>(current, key) ?? { key, loading: true, offline: false, generation });
        let settled = false;
        // on a first open the copy stored on the device, if its rights still hold, shows while the server is asked;
        // a refresh of shown text never reads it, and a confirmed denial removes it either way
        if (opt.cache !== false && !shown.current) void readCache(key, validate, userId).then(stored => {
          if (!live() || settled || !stored || (scoped && generation !== cacheGeneration())) return;
          setState(previous => currentState(previous, key, userId, scoped) && previous.data !== undefined ? previous
            : { key, data: stored, grant: grantFor(stored), generation, loading: false, offline: false });
        }, () => {});
        started.current = { at: Date.now(), changes };
        try {
          const load = () => (opt.load ? opt.load() : current.api(path, validate)) as Promise<T>;
          const value = await (force ? load() : shared(current, key, load));
          settled = true;
          if (!live()) return;
          if (!validate(value)) throw new ApiError(502, current.t('Ответ сервера не поддерживается', 'Unsupported server response'));
          const grant = grantFor(value);
          const json = JSON.stringify(value);
          const memory = memoryOf(current), known = memory.get(key);
          if (opt.cache !== false && !(known?.json === json && known.generation === generation)) await writeCache(key, value, grant, generation);
          if (!grantValid(grant, userId)) throw new ApiError(403, current.t('Срок доступа истёк', 'Access has expired'));
          if (generation === cacheGeneration()) memory.set(key, { data: value, grant, generation, json });
          // the same answer again keeps the shown state: a re-render redraws every chart of the screen from scratch
          if (live() && (!(scoped || grant) || generation === cacheGeneration())) setState(previous => previous.key === key && !previous.loading
            && !previous.offline && previous.error === undefined && previous.generation === generation && sameGrant(previous.grant, grant)
            && previous.json === json
            ? previous : { key, data: value, grant, generation, json, loading: false, offline: false });
        } catch (error) {
          settled = true;
          if (!live()) return;
          const status = error instanceof ApiError ? error.status : 0;
          if ([401, 402, 403, 404, 410].includes(status)) { memoryOf(current).delete(key); dropCache(key); }
          const transient = status === 0 || status === 429 || status >= 500;
          const cached = opt.cache !== false && transient ? await readCache(key, validate, userId) : null;
          if (live() && (!scoped || generation === cacheGeneration())) setState(previous => {
            const retain = transient && currentState(previous, key, userId, scoped);
            const grant = cached ? grantFor(cached) : retain ? previous.grant : undefined;
            const data = grantValid(grant, userId) ? cached ?? (retain ? previous.data : undefined) : undefined;
            return { key, data, grant: data === undefined ? undefined : grant, generation, loading: false, offline: data !== undefined, gone: status === 404 || status === 410,
              error: data !== undefined ? undefined : error instanceof Error ? error.message : current.t('Не удалось загрузить', 'Unable to load') };
          });
        }
      })();
    };
    ask.current(false);
    return () => { alive = false; ask.current = () => {}; };
  }, [key, app.ready, app.version, path]);
  const disabled = !path || (options.private && (!app.session || app.session.deletion));
  const visible = disabled ? { key, loading: false, offline: false } : currentState(state, key, app.session?.user.id, !!(options.private || options.accountScoped))
    ? state : { key, loading: true, offline: false };
  return { data: visible.data, error: visible.error, gone: 'gone' in visible ? visible.gone : undefined, loading: visible.loading, offline: visible.offline, reload, recheck };
}
