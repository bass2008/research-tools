import { expect, it, jest } from '@jest/globals';

let mockEmbedded = false;
jest.mock('expo-updates', () => ({ isEnabled: true, get isEmbeddedLaunch() { return mockEmbedded; }, manifest: { extra: { number: 7, critical: false } } }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.2.0', android: { versionCode: 12 }, extra: {} } } }));
jest.mock('../config', () => ({ config: { release: 'mobile@1.2.0' } }));

import { isCritical, releaseName, versionBelow, versionLabel } from '../updates';

it('counts JS updates in the third number of the store version, without the store code', () => {
  mockEmbedded = true;
  expect(versionLabel()).toBe('1.2.0');
  mockEmbedded = false;
  expect(versionLabel()).toBe('1.2.7');
  expect(releaseName()).toBe('mobile@1.2.0+7');
});

it.each([
  ['1.2.0', '1.3.0', true], ['1.2.0', '1.2.0', false], ['1.10.0', '1.9.9', false], ['0.9.9', '1.0.0', true],
  ['1.2.0', '0.0.0', false], ['garbage', '1.0.0', true],
])('%s is below %s: %s', (version, than, below) => {
  expect(versionBelow(version, than)).toBe(below);
});

it('treats only an explicit flag as critical', () => {
  expect(isCritical({ extra: { critical: true } })).toBe(true);
  expect(isCritical({ extra: { critical: 'yes' } })).toBe(false);
  expect(isCritical(undefined)).toBe(false);
});
