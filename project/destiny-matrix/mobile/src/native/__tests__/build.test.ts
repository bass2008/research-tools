import { expect, it, jest } from '@jest/globals';
import { buildKind, buildLabel } from '../build';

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
});
