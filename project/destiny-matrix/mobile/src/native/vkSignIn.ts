import * as WebBrowser from 'expo-web-browser';
import { report } from './report';
import { record } from './http';

// The server keeps the PKCE verifier; the app holds only the flow key and opens VK in a browser tab.
export interface VkChallenge { challenge: string; url: string; params: { redirect_uri: string } }
export const isVkChallenge = (value: unknown): value is VkChallenge => record(value) &&
  typeof value.challenge === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value.challenge) &&
  typeof value.url === 'string' && value.url.startsWith('https://id.vk.ru/authorize?') && value.url.length <= 4096 &&
  record(value.params) && typeof value.params.redirect_uri === 'string' &&
  /^vk[1-9]\d{0,19}:\/\/vk\.ru\/blank\.html$/.test(value.params.redirect_uri);
export const isVkConfig = (value: unknown): value is { enabled: boolean } => record(value) && typeof value.enabled === 'boolean';

export interface VkCode { state: string; code: string; device_id: string }

export class NativeVkError extends Error {
  constructor() { super('VK ID sign-in could not be completed'); }
}

// React Native's URLSearchParams lacks get(): the redirect's query is read by hand.
function query(url: string): Record<string, string> {
  const at = url.indexOf('?');
  const raw = at < 0 ? '' : url.slice(at + 1).split('#')[0];
  const out: Record<string, string> = {};
  for (const pair of raw.split('&')) {
    if (!pair) continue;
    const cut = pair.indexOf('=');
    const key = cut < 0 ? pair : pair.slice(0, cut), value = cut < 0 ? '' : pair.slice(cut + 1);
    try { out[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' ')); } catch { /* quiet: skip malformed */ }
  }
  return out;
}

// null: the person closed the VK page.
export async function requestVkCode(challenge: VkChallenge): Promise<VkCode | null> {
  const scheme = challenge.params.redirect_uri.slice(0, challenge.params.redirect_uri.indexOf('://') + 3);
  let result: Awaited<ReturnType<typeof WebBrowser.openAuthSessionAsync>>;
  try { result = await WebBrowser.openAuthSessionAsync(challenge.url, scheme); }
  catch (error) { report('VkSignInFailed', 'browser', 'vk_sign_in'); throw error; }
  if (result.type !== 'success' || !result.url.startsWith(scheme)) return null;
  const back = query(result.url);
  if (back.error === 'access_denied') return null;
  const { state, code, device_id } = back;
  if (back.error || !state || !code || !device_id || [state, code, device_id].some(value => value.length > 2048)) {
    // the server saw only the challenge: without this a broken VK answer looks like a person who changed their mind
    report('VkSignInFailed', back.error || 'bad_answer', 'vk_sign_in');
    throw new NativeVkError();
  }
  return { state, code, device_id };
}
