import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import { useApp } from './AppState';
import { config } from '../native/config';
import { isRecord } from '../native/http';
import { versionLabel } from '../native/updates';
import { analyticsDeviceId } from '../native/analytics';

const AGAIN_MS = 10 * 60 * 1000;

export const appVersion = versionLabel;

export function appSource(): 'rustore' | 'google' | 'local' {
  if (config.local) return 'local';
  return Constants.expoConfig?.extra?.store === 'rustore' ? 'rustore' : 'google';
}

// the app's twin of the site's Metrika visit (web/lib/metrikaClient.ts) for the admin's «Визиты» and «Мобильное»:
// on a signed-in launch, a sign-in and a return to the app, at most every ten minutes
export function AppVisit() {
  const { session, api, ready } = useApp();
  const latest = useRef(api);
  useEffect(() => { latest.current = api; }, [api]);
  const token = session && !session.deletion ? session.token : null;
  useEffect(() => {
    if (!ready || !token) return;
    let last = 0;
    const send = () => {
      if (Date.now() - last < AGAIN_MS) return;
      last = Date.now();
      void analyticsDeviceId().then(appmetrica => latest.current('/mobile/visit', isRecord, { method: 'POST',
        body: { app_version: appVersion(), source: appSource(), ...(appmetrica ? { appmetrica_id: appmetrica } : {}) } }))
        .catch(() => { last = 0; });
    };
    send();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') send(); });
    return () => sub.remove();
  }, [ready, token]);
  return null;
}
