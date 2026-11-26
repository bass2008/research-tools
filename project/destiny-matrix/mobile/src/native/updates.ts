import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { config } from './config';

type Extra = { number?: unknown; critical?: unknown };
const extraOf = (manifest: unknown): Extra => (manifest as { extra?: Extra } | undefined)?.extra ?? {};

// +N of the JS update this launch runs; null — the JS built into the APK
export function updateNumber(): number | null {
  if (!Updates.isEnabled || Updates.isEmbeddedLaunch) return null;
  const number = extraOf(Updates.manifest).number;
  return typeof number === 'number' && Number.isInteger(number) ? number : null;
}

export const isCritical = (manifest: unknown) => extraOf(manifest).critical === true;

export function nativeVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

// «1.2.0+7 (12)»: docs/mobile-requirements.md «Версии и обновления»
export function versionLabel(): string {
  const n = updateNumber(), code = Constants.expoConfig?.android?.versionCode;
  return `${nativeVersion()}${n ? `+${n}` : ''}${code ? ` (${code})` : ''}`;
}

export function releaseName(): string {
  const n = updateNumber();
  return n ? `${config.release}+${n}` : config.release;
}

export function versionBelow(version: string, than: string): boolean {
  const parts = (value: string) => /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value) ? value.split('.').map(Number) : [0, 0, 0];
  const [a, b] = [parts(version), parts(than)];
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}
