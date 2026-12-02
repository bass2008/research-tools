import { afterEach, expect, it, jest } from '@jest/globals';

const mockInit = jest.fn();
jest.mock('@sentry/react-native', () => ({ init: (options: unknown) => mockInit(options) }));
jest.mock('../config', () => ({ config: { release: 'mobile@test', local: true, errorsDsn: 'https://key@k1.hawk.so/0' } }));
jest.mock('../device', () => ({ lastExit: () => null, crashProbe: () => {}, nativeCrashProbe: () => {} }));
jest.mock('../cache', () => ({ readDeviceData: async () => 0, writeDeviceData: async () => {} }));
jest.mock('../updates', () => ({ releaseName: () => 'mobile@test' }));

afterEach(() => { mockInit.mockClear(); });
const start = (os: 'ios' | 'android') => jest.isolateModules(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  (require('react-native') as typeof import('react-native')).Platform.OS = os;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  (require('../errors') as typeof import('../errors')).startErrorReports();
});

it('sends iOS reports from JS: nothing starts the native SDK there, and its transport would drop them', () => {
  start('ios');
  expect(mockInit).toHaveBeenCalledWith(expect.objectContaining({ enableNative: false, autoInitializeNativeSdk: false }));
});

it('keeps the native transport on Android, where the app starts the native SDK with its allowlist', () => {
  start('android');
  expect(mockInit).toHaveBeenCalledWith(expect.objectContaining({ enableNative: true, autoInitializeNativeSdk: false }));
});
