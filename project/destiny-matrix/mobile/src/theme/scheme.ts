import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { LIGHT } from './lightMap';

export type Scheme = 'light' | 'gold';
const KEY = 'arcana.scheme';

function stored(): Scheme {
  try {
    return SecureStore.getItem(KEY) === 'light' ? 'light' : 'gold';
  } catch {
    return 'gold';
  }
}

let current: Scheme = stored();
const listeners = new Set<() => void>();

export const getScheme = () => current;

export function setScheme(next: Scheme) {
  if (next === current) return;
  current = next;
  try { SecureStore.setItem(KEY, next); } catch { /* quiet: the choice still applies until restart */ }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const useScheme = () => useSyncExternalStore(subscribe, getScheme, getScheme);

const HEX = /#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?\b/g;
const cache = new Map<string, string>();

// Colours are written in the gold palette; the light scheme swaps each one for its site counterpart.
export function c<T extends string>(value: T): T {
  if (current === 'gold') return value;
  let mapped = cache.get(value);
  if (mapped === undefined) {
    mapped = value.replace(HEX, (match, rgb: string, alpha = '') => {
      const light = LIGHT[rgb.toLowerCase()];
      return light ? `#${light}${alpha}` : match;
    });
    cache.set(value, mapped);
  }
  return mapped as T;
}

// Module-level style sheets are built once per scheme, on first use.
export function themed<T extends object>(make: () => T): T {
  const built: Partial<Record<Scheme, T>> = {};
  const get = () => (built[current] ??= make());
  return new Proxy({} as T, {
    get: (_, key) => Reflect.get(get(), key),
    has: (_, key) => Reflect.has(get(), key),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_, key) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(get(), key);
      return descriptor && { ...descriptor, configurable: true };
    },
  });
}

export function tokens<T extends Record<string, unknown>>(gold: T): T {
  const out = {} as T;
  for (const key of Object.keys(gold)) {
    const value = gold[key];
    Object.defineProperty(out, key, { enumerable: true, get: () => (typeof value === 'string' ? c(value) : value) });
  }
  return out;
}
