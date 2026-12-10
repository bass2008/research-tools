import * as SecureStore from 'expo-secure-store';
import { safeAuthReturn } from './authReturn';

const KEY = 'arcana.signup-return';
// the registration letter lives a day (api/app/account_operations.py)
const DAY = 24 * 60 * 60 * 1000;

// A registration letter opened in the app itself returns where the registration began (the «Купить» of a guest),
// not to the cabinet; the screen that waited for the letter is gone by then if the app was closed
export async function rememberSignupReturn(path: string) {
  await SecureStore.setItemAsync(KEY, JSON.stringify({ path, at: Date.now() })).catch(() => { /* quiet: the return place after sign-up */ });
}

export async function takeSignupReturn(now = Date.now()): Promise<string> {
  const raw = await SecureStore.getItemAsync(KEY).catch(() => /* quiet: the return place after sign-up */ null);
  if (!raw) return '/account';
  await SecureStore.deleteItemAsync(KEY).catch(() => { /* quiet: the return place after sign-up */ });
  try {
    const { path, at } = JSON.parse(raw) as { path?: unknown; at?: unknown };
    return typeof at === 'number' && now - at < DAY ? safeAuthReturn(path) : '/account';
  } catch { return '/account'; }
}
