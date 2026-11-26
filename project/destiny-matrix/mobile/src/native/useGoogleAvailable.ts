import { useEffect, useState } from 'react';
import { useApp } from '../state/AppState';
import { record } from './http';
import { config as build } from './config';

interface GoogleConfig { enabled: boolean; client_id: string | null }
const isGoogleConfig = (value: unknown): value is GoogleConfig => record(value) && typeof value.enabled === 'boolean';

// the server decides by the request's country: in Russia Google sign-in is off (docs/user-country-ip.md);
// the RuStore build has no Google button at all (docs/mobile-rustore.md)
export function useGoogleAvailable(wanted: boolean): boolean {
  const { api } = useApp();
  const [available, setAvailable] = useState(false);
  const active = wanted && build.store !== 'rustore';
  useEffect(() => {
    if (!active) return;
    let live = true;
    api('/mobile/auth/google/config', isGoogleConfig, { anonymous: true })
      .then(config => { if (live) setAvailable(isGoogleConfig(config) && config.enabled); })
      .catch(() => { if (live) setAvailable(false); });
    return () => { live = false; };
  }, [active, api]);
  return active && available;
}
