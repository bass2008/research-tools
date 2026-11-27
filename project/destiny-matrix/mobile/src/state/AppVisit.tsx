import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import { useApp } from './AppState';
import { config } from '../native/config';
import { isRecord } from '../native/http';
import { versionLabel } from '../native/updates';
import { analyticsDeviceId } from '../native/analytics';
import { installId } from '../native/install';

const AGAIN_MS = 10 * 60 * 1000;

export const appVersion = versionLabel;

export function appSource(): 'rustore' | 'google' | 'local' {
  if (config.local) return 'local';
  return Constants.expoConfig?.extra?.store === 'rustore' ? 'rustore' : 'google';
}

// the app's twin of the site's Metrika visit (web/lib/metrikaClient.ts) for the admin's «Визиты» and «Мобильное»:
// on every launch, signed in or not (the owner wants every install seen), a sign-in and a return to the app,
// at most every ten minutes; the server gives the launches before a sign-in to the account
export function AppVisit() {
  const { session, api, ready } = useApp();
  const latest = useRef(api);
  useEffect(() => { latest.current = api; }, [api]);
  const token = session && !session.deletion ? session.token : null;
  useEffect(() => {
    if (!ready) return;
    const install = installId();
    if (!token && !install) return;
    let last = 0;
    const send = () => {
      if (Date.now() - last < AGAIN_MS) return;
      last = Date.now();
      void analyticsDeviceId().then(appmetrica => latest.current('/mobile/visit', isRecord, { method: 'POST',
        body: { app_version: appVersion(), source: appSource(), ...(install ? { install_id: install } : {}),
          ...(appmetrica ? { appmetrica_id: appmetrica } : {}) } }))
        .catch(() => { last = 0; });
    };
    send();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') send(); });
    return () => sub.remove();
  }, [ready, token]);
  return null;
}
