import { config } from './config';

// the kind of build the admin's «Все устройства» shows (docs/mobile-builds.md)
export function buildKind(): string {
  if (config.local) return 'dev';
  return `${config.store}-${config.prerelease ? 'prerelease' : 'release'}`;
}

// docs/mobile-builds.md: the developer panel names the build as the admin's «Все устройства» does
export function buildLabel(kind: string, t: (ru: string, en: string) => string): string {
  const store = kind.startsWith('google') ? 'Google Play' : 'RuStore';
  if (kind === 'dev') return t('дев', 'dev');
  return kind.endsWith('prerelease') ? `${store} ${t('пре-релиз', 'pre-release')}` : `${store} ${t('релиз', 'release')}`;
}
