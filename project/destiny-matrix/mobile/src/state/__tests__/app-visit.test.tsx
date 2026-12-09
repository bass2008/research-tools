import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { AppVisit } from '../AppVisit';

const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
let mockSession: Record<string, unknown> | null = null;
jest.mock('../AppState', () => ({ useApp: () => ({ session: mockSession, api: mockApi, ready: true }) }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.2.0', android: { versionCode: 3 }, extra: {} } } }));
jest.mock('../../native/config', () => ({ config: { local: false, store: 'google' } }));
let mockInstall: string | null = null;
let mockDevice: string | null = null;
jest.mock('../../native/install', () => ({ installId: () => mockInstall, deviceId: async () => mockDevice }));

beforeEach(() => { jest.clearAllMocks(); mockInstall = null; mockDevice = null; mockApi.mockResolvedValue({ ok: true }); });

it('records a signed-in launch with the app version and where the build came from', async () => {
  mockSession = { token: 't', user: { id: 1, email: 'a@b.ru' } };
  await render(<AppVisit />);
  expect(mockApi).toHaveBeenCalledWith('/mobile/visit', expect.any(Function), { method: 'POST', body: { app_version: '0.2.0', source: 'google' } });
});

it('records a launch without an account by its install, so the admin sees every phone', async () => {
  mockSession = null;
  mockInstall = 'a83e3d46-0433-4965-a4e4-5d1b7c2f9e10';
  await render(<AppVisit />);
  expect(mockApi).toHaveBeenCalledWith('/mobile/visit', expect.any(Function),
    { method: 'POST', body: { app_version: '0.2.0', source: 'google', install_id: 'a83e3d46-0433-4965-a4e4-5d1b7c2f9e10' } });
});

it('names the phone too, so the admin sees one device across reinstalls', async () => {
  mockSession = null;
  mockInstall = 'a83e3d46-0433-4965-a4e4-5d1b7c2f9e10';
  mockDevice = '0a1b2c3d4e5f6071';
  await render(<AppVisit />);
  await act(async () => { await Promise.resolve(); });
  expect(mockApi).toHaveBeenCalledWith('/mobile/visit', expect.any(Function), { method: 'POST',
    body: { app_version: '0.2.0', source: 'google', install_id: 'a83e3d46-0433-4965-a4e4-5d1b7c2f9e10', device_id: '0a1b2c3d4e5f6071' } });
});

it('sends nothing for a guest when the build cannot name its install', async () => {
  mockSession = null;
  mockInstall = null;
  await render(<AppVisit />);
  expect(mockApi).not.toHaveBeenCalled();
});

const INSTALL = 'a83e3d46-0433-4965-a4e4-5d1b7c2f9e10';
let stateListener: ((state: string) => void) | null = null;

function onScreen() {
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    stateListener = listener as (state: string) => void;
    return { remove: () => { stateListener = null; } } as ReturnType<typeof AppState.addEventListener>;
  });
}
const times = () => mockApi.mock.calls.filter(([path]) => path.endsWith('/time')).map(([path, , options]) => [path, (options as { body: { seconds: number } }).body.seconds]);
const visits = () => mockApi.mock.calls.filter(([path]) => path === '/mobile/visit').length;
const pass = async (ms: number) => { await act(async () => { jest.advanceTimersByTime(ms); await Promise.resolve(); }); };

afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it('counts the time on screen in five-second ticks, sends it each minute and when the app leaves the screen', async () => {
  jest.useFakeTimers();
  onScreen();
  mockSession = null;
  mockInstall = INSTALL;
  mockApi.mockImplementation(async path => path === '/mobile/visit' ? { ok: true, visit_id: 7 } : { ok: true });
  await render(<AppVisit />);
  await act(async () => { await Promise.resolve(); });
  await pass(59_000);
  expect(times()).toEqual([]);
  await pass(1_000);
  expect(times()).toEqual([['/mobile/visit/7/time', 60]]);
  expect(mockApi).toHaveBeenLastCalledWith('/mobile/visit/7/time', expect.any(Function), { method: 'POST', body: { seconds: 60, install_id: INSTALL } });
  await pass(25_000);
  await act(async () => { stateListener?.('background'); });
  expect(times()).toEqual([['/mobile/visit/7/time', 60], ['/mobile/visit/7/time', 85]]);
  await pass(5 * 60_000);                                   // off screen: no ticks
  await act(async () => { stateListener?.('active'); });    // back within ten minutes: the same visit goes on
  await pass(60_000);
  expect(visits()).toBe(1);
  expect(times().at(-1)).toEqual(['/mobile/visit/7/time', 145]);
  await act(async () => { stateListener?.('background'); });
  await pass(11 * 60_000);
  mockApi.mockImplementation(async path => path === '/mobile/visit' ? { ok: true, visit_id: 8 } : { ok: true });
  await act(async () => { stateListener?.('active'); });    // back after ten minutes: a new visit, its time from zero
  await act(async () => { await Promise.resolve(); });
  await pass(60_000);
  expect(visits()).toBe(2);
  expect(times().at(-1)).toEqual(['/mobile/visit/8/time', 60]);
});

it('keeps a launch of a few seconds: five seconds on screen are sent when the app leaves it', async () => {
  jest.useFakeTimers();
  onScreen();
  mockSession = null;
  mockInstall = INSTALL;
  mockApi.mockImplementation(async path => path === '/mobile/visit' ? { ok: true, visit_id: 7 } : { ok: true });
  await render(<AppVisit />);
  await act(async () => { await Promise.resolve(); });
  await pass(7_000);
  await act(async () => { stateListener?.('background'); });
  expect(times()).toEqual([['/mobile/visit/7/time', 5]]);
});

it('starts a new visit when the server has lost the old one and waits a minute after any other failure', async () => {
  const { ApiError } = jest.requireActual<typeof import('../../native/http')>('../../native/http');
  jest.useFakeTimers();
  onScreen();
  mockSession = null;
  mockInstall = INSTALL;
  let next = 7, lost = true;
  mockApi.mockImplementation(async path => {
    if (path === '/mobile/visit') return { ok: true, visit_id: next++ };
    if (path === '/mobile/visit/7/time' && lost) throw new ApiError(404, 'Visit not found');
    if (path === '/mobile/visit/8/time') throw new ApiError(503, 'Unavailable');
    return { ok: true };
  });
  await render(<AppVisit />);
  await act(async () => { await Promise.resolve(); });
  await pass(60_000);                                      // visit 7 is gone: a new visit, not a request every tick
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(visits()).toBe(2);
  await pass(60_000);                                      // visit 8 fails: one try, then quiet for a minute
  await pass(50_000);
  expect(times().filter(([path]) => path === '/mobile/visit/8/time')).toHaveLength(1);
  await pass(10_000);
  expect(times().filter(([path]) => path === '/mobile/visit/8/time')).toHaveLength(2);
  expect(times().filter(([path]) => path === '/mobile/visit/7/time')).toHaveLength(1);
});
