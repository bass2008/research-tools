import { beforeEach, expect, it, jest } from '@jest/globals';
import type { LastExit } from '../device';
import { cleanEvent, reportLastExit } from '../errors';

const mockCapture = jest.fn();
jest.mock('@sentry/react-native', () => ({ captureException: (...a: unknown[]) => mockCapture(...a) }));
jest.mock('../config', () => ({ config: { release: 'mobile@test', local: false, errorsDsn: 'https://key@k1.hawk.so/0' } }));
let mockExit: LastExit | null = null;
jest.mock('../device', () => ({ lastExit: () => mockExit, crashProbe: () => {} }));
let mockStored: unknown = null;
jest.mock('../cache', () => ({
  readDeviceData: async () => mockStored,
  writeDeviceData: async (_key: string, value: unknown) => { mockStored = value; },
}));

const NATIVE = 5, LOW_MEMORY = 3, USER = 10;
const sent = () => mockCapture.mock.calls.map(([error]) => (error as Error).message);
beforeEach(() => { mockCapture.mockClear(); mockStored = 1000; mockExit = null; });

it('reports a crash in native code once, at the next launch, by its reason and whether it was on screen', async () => {
  mockExit = { reason: NATIVE, timestamp: 2000, visible: true };
  await reportLastExit();
  await reportLastExit();
  mockExit = { reason: NATIVE, timestamp: 3000, visible: false };
  await reportLastExit();
  expect(sent()).toEqual(['ArcanaExitCrashNative', 'ArcanaExitCrashNativeBackground']);
});

it('keeps quiet about ordinary ends: the user, a background kill for memory, the history before the first look', async () => {
  mockExit = { reason: USER, timestamp: 2000, visible: true };
  await reportLastExit();
  mockExit = { reason: LOW_MEMORY, timestamp: 3000, visible: false };
  await reportLastExit();
  mockStored = null;
  mockExit = { reason: NATIVE, timestamp: 4000, visible: true };
  await reportLastExit();
  expect(sent()).toEqual([]);
  expect(mockStored).toBe(4000);
  mockExit = { reason: LOW_MEMORY, timestamp: 5000, visible: true };
  await reportLastExit();
  expect(sent()).toEqual(['ArcanaExitLowMemory']);
});

it('reports the first failure of a fresh install, whose history was empty at the first look', async () => {
  mockStored = null;
  await reportLastExit();
  mockExit = { reason: NATIVE, timestamp: 2000, visible: true };
  await reportLastExit();
  expect(sent()).toEqual(['ArcanaExitCrashNative']);
});

it('lets the exit names through the privacy filter, nothing else of the kind', () => {
  const value = (text: string) => cleanEvent({ type: undefined, exception: { values: [{ type: 'Error', value: text }] } }).exception?.values?.[0].value;
  expect(value('ArcanaExitCrashNative')).toBe('ArcanaExitCrashNative');
  expect(value('ArcanaExit crash at 14.06.1987')).toBe('Unexpected application error');
});
