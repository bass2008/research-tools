import { expect, it, jest } from '@jest/globals';
import { buildKind, buildLabel, pushLabel } from '../build';

const mockConfig = { local: false, prerelease: false, store: 'rustore' };
jest.mock('../config', () => ({ get config() { return mockConfig; } }));

it('names the build as the admin shows it: dev, the store pre-release or the store release', () => {
  expect(buildKind()).toBe('rustore-release');
  mockConfig.prerelease = true;
  expect(buildKind()).toBe('rustore-prerelease');
  mockConfig.local = true;
  expect(buildKind()).toBe('dev');
});

it('names the build in the developer panel as in the admin', () => {
  const t = (ru: string) => ru;
  expect(buildLabel('dev', t)).toBe('дев');
  expect(buildLabel('rustore-prerelease', t)).toBe('RuStore пре-релиз');
  expect(buildLabel('rustore-release', t)).toBe('RuStore релиз');
  expect(buildLabel('google-release', t)).toBe('Google Play релиз');
  expect(buildLabel('apple-prerelease', t)).toBe('App Store пре-релиз');
  expect(buildLabel('apple-release', t)).toBe('App Store релиз');
});

it('names the push channel and, for RuStore, the dev or the store project by the build', () => {
  const t = (ru: string) => ru;
  expect(pushLabel('', '', t)).toBe('нет');
  expect(pushLabel('fcm', 'arcana-sense', t)).toBe('FCM · arcana-sense');
  mockConfig.local = true;
  expect(pushLabel('rustore', 'devProject123', t)).toBe('RuStore · дев · devPro…');
  mockConfig.local = false;
  expect(pushLabel('rustore', 'storeProject1', t)).toBe('RuStore · прод · storeP…');
});
