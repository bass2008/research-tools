import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { config } from './config';

type Extra = { number?: unknown; critical?: unknown };
const extraOf = (manifest: unknown): Extra => (manifest as { extra?: Extra } | undefined)?.extra ?? {};

// the number of the JS update this launch runs (2 of «1.0.2» on build 1.0.0); null — the JS built into the APK
export function updateNumber(): number | null {
  if (!Updates.isEnabled || Updates.isEmbeddedLaunch) return null;
  const number = extraOf(Updates.manifest).number;
  return typeof number === 'number' && Number.isInteger(number) ? number : null;
}

export const isCritical = (manifest: unknown) => extraOf(manifest).critical === true;

export function nativeVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

// store build 1.2.0 with JS update 7 is «1.2.7»: the third number belongs to updates (docs/mobile-requirements.md «Версии и обновления»)
export function versionLabel(): string {
  const version = nativeVersion(), n = updateNumber();
  if (!n) return version;
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return parts ? `${parts[1]}.${parts[2]}.${Number(parts[3]) + n}` : version;
}

// Hawk's release of this launch: «mobile@1.0.2» for update 2 on build 1.0.0, as ota-publish.sh names its source maps
export function releaseName(): string {
  return updateNumber() ? config.release.replace(/\d+\.\d+\.\d+/, versionLabel()) : config.release;
}

export function versionBelow(version: string, than: string): boolean {
  const parts = (value: string) => /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value) ? value.split('.').map(Number) : [0, 0, 0];
  const [a, b] = [parts(version), parts(than)];
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}
