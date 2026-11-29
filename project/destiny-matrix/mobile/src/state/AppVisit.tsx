import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import { useApp } from './AppState';
import { config } from '../native/config';
import { ApiError, isRecord } from '../native/http';
import { versionLabel } from '../native/updates';
import { analyticsDeviceId } from '../native/analytics';
import { installId } from '../native/install';

// a return after ten minutes away is a new visit; the time on screen is counted in ten-second ticks and sent each minute
const AGAIN_MS = 10 * 60 * 1000;
const TICK_MS = 10 * 1000;
const SEND_EVERY_S = 60;

export const appVersion = versionLabel;

export function appSource(): 'rustore' | 'google' | 'local' {
  if (config.local) return 'local';
  return Constants.expoConfig?.extra?.store === 'rustore' ? 'rustore' : 'google';
}

// the app's twin of the site's Metrika visit (web/lib/metrikaClient.ts) for the admin's «Мобильные визиты»: a visit
// on every launch, signed in or not (the owner wants every install seen), on a sign-in and on a return after ten
// minutes away; the server gives the launches before a sign-in to the account. While the app is on screen a tick every
// ten seconds adds to the visit's time, sent each minute and when the app leaves the screen
export function AppVisit() {
  const { session, api, ready } = useApp();
  const latest = useRef(api);
  useEffect(() => { latest.current = api; }, [api]);
  const token = session && !session.deletion ? session.token : null;
  useEffect(() => {
    if (!ready) return;
    const install = installId();
    if (!token && !install) return;
    let begun = false, visit: number | null = null, seconds = 0, sent = 0, away = 0, quiet = 0;
    let timer: ReturnType<typeof setInterval> | null = null;
    const send = () => {
      if (visit === null || seconds <= sent || Date.now() < quiet) return;
      const id = visit, value = seconds;
      void latest.current(`/mobile/visit/${id}/time`, isRecord, { method: 'POST',
        body: { seconds: value, ...(install ? { install_id: install } : {}) } })
        .then(() => { if (visit === id) sent = Math.max(sent, value); })
        .catch(e => {
          if (visit !== id) return;
          // the server has no such visit (a deleted account, a replaced base): a new one, now or on the next return;
          // any other failure waits a minute instead of asking again on every tick
          if (e instanceof ApiError && e.status === 404) { begun = false; visit = null; if (timer) start(); }
          else quiet = Date.now() + SEND_EVERY_S * 1000;
        });
    };
    const start = () => {
      begun = true; visit = null; seconds = 0; sent = 0; quiet = 0;
      void analyticsDeviceId().then(appmetrica => latest.current('/mobile/visit', isRecord, { method: 'POST',
        body: { app_version: appVersion(), source: appSource(), ...(install ? { install_id: install } : {}),
          ...(appmetrica ? { appmetrica_id: appmetrica } : {}) } }))
        .then(answer => { visit = typeof answer.visit_id === 'number' ? answer.visit_id : null; send(); })
        .catch(() => { begun = false; });
    };
    const tick = () => { seconds += TICK_MS / 1000; if (seconds - sent >= SEND_EVERY_S) send(); };
    const resume = () => {
      if (timer) return;
      if (!begun || Date.now() - away >= AGAIN_MS) start();
      timer = setInterval(tick, TICK_MS);
    };
    const pause = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
      away = Date.now();
      send();
    };
    if (AppState.currentState !== 'background') resume();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') resume(); else pause(); });
    return () => { sub.remove(); pause(); };
  }, [ready, token]);
  return null;
}
