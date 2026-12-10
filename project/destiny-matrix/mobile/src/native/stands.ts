import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { config } from './config';

export interface Stand { id: 'local' | 'test' | 'prod'; base: string }

// The developer panel switches between these fixed stands only.
export const STANDS: Stand[] = [
  { id: 'local', get base() { return config.localBase; } },
  { id: 'test', base: 'https://test.arcana-sense.com' },
  { id: 'prod', base: 'https://arcana-sense.com' },
];
export const isStand = (base: string) => STANDS.some(stand => stand.base === base);

// Basic Auth of a password-protected stand: the test stand's from its build variable, the build's own server's from EXPO_PUBLIC_API_BASIC
export function basicFor(base: string): string | undefined {
  if (base === 'https://test.arcana-sense.com' && config.testBasic) return config.testBasic;
  return base === config.apiBase && config.basic ? config.basic : undefined;
}

export const PING_TIMEOUT = 10_000;

// the stand is up when its /api/health/ping answers «ok» within ten seconds
export async function ping(base: string): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PING_TIMEOUT);
  const basic = basicFor(base);
  try {
    const response = await fetch(`${base}/api/health/ping`, { credentials: 'omit', signal: abort.signal,
      headers: { Accept: 'application/json', 'X-Arcana-Client': 'mobile', ...(basic ? { Authorization: `Basic ${basic}` } : {}) } });
    const data: unknown = await response.json().catch(() => /* quiet: the developer's stand list */ null);
    return response.ok && !!data && typeof data === 'object' && (data as { ok?: unknown }).ok === true;
  } catch {
    return false;
  } finally { clearTimeout(timer); }
}

// Five taps on the version in the settings show the developer panel, five more hide it; the choice survives a restart.
const KEY = 'arcana.dev';
let open = (() => { try { return SecureStore.getItem(KEY) === '1'; } catch { return false; } })();
const listeners = new Set<() => void>();
export const getDevPanel = () => open;
export function toggleDevPanel() {
  open = !open;
  try { SecureStore.setItem(KEY, open ? '1' : '0'); } catch { /* quiet: still applies until restart */ }
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useDevPanel = () => useSyncExternalStore(subscribe, getDevPanel, getDevPanel);
