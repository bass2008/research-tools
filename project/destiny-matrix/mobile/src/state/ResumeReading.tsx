import { useEffect, useRef } from 'react';
import { AppState, Linking } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { router, useGlobalSearchParams, usePathname, useRootNavigationState, type Href } from 'expo-router';

const KEY = 'arcana.resume-reading';
const READING = /^\/(report|reading\/|pair-chapter|individual-reading\/|encyclopedia\/reading)/;
const FRESH_MS = 6 * 60 * 60 * 1000;

// Android may kill the app in the background; the next cold start goes back to the reading screen it was on.
export function ResumeReading() {
  const path = usePathname();
  const params = useGlobalSearchParams();
  const current = READING.test(path)
    ? `${path}?${new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === 'string'))}` : '';
  const here = useRef('');
  useEffect(() => { here.current = current; }, [current]);
  const nav = useRootNavigationState();
  const restored = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      try {
        if (state === 'background' && here.current) SecureStore.setItem(KEY, JSON.stringify({ href: here.current, at: Date.now() }));
        else if (state === 'active') void SecureStore.deleteItemAsync(KEY);
      } catch { /* quiet: a lost place is only a convenience */ }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (restored.current || !nav?.key) return;
    restored.current = true;
    let saved: { href?: string; at?: number } | null = null;
    try { saved = JSON.parse(SecureStore.getItem(KEY) ?? 'null'); } catch { saved = null; }
    void SecureStore.deleteItemAsync(KEY).catch(() => /* quiet: the resume place */ undefined);
    if (!saved?.href || !READING.test(saved.href) || Date.now() - (saved.at ?? 0) > FRESH_MS) return;
    const href = saved.href;
    void Linking.getInitialURL().then(url => { if (!url) router.push(href as Href); }).catch(() => /* quiet: no launch link means no resume */ undefined);
  }, [nav?.key]);
  return null;
}
