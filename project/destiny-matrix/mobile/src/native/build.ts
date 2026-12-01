import { config } from './config';

// the kind of build the admin's «Установки приложения» shows (docs/mobile-builds.md)
export function buildKind(): string {
  if (config.local) return 'dev';
  return `${config.store}-${config.prerelease ? 'prerelease' : 'release'}`;
}

// docs/mobile-builds.md: the developer panel names the build as the admin's «Установки приложения» does
export function buildLabel(kind: string, t: (ru: string, en: string) => string): string {
  const store = kind.startsWith('google') ? 'Google Play' : kind.startsWith('apple') ? 'App Store' : 'RuStore';
  if (kind === 'dev') return t('дев', 'dev');
  return kind.endsWith('prerelease') ? `${store} ${t('пре-релиз', 'pre-release')}` : `${store} ${t('релиз', 'release')}`;
}

// docs/mobile-builds.md «Пуши»: a RuStore project follows the signing key — the dev build carries the debug key's
// project, the store builds the release key's; Firebase is one project for all builds
export function pushLabel(provider: string, project: string, t: (ru: string, en: string) => string): string {
  if (!provider) return t('нет', 'none');
  if (provider === 'fcm') return `FCM · ${project}`;
  return `RuStore · ${config.local ? t('дев', 'dev') : t('прод', 'prod')} · ${project.slice(0, 6)}…`;
}
