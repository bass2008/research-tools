import { beforeEach, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { AppVisit } from '../AppVisit';

const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
let mockSession: Record<string, unknown> | null = null;
jest.mock('../AppState', () => ({ useApp: () => ({ session: mockSession, api: mockApi, ready: true }) }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.2.0', android: { versionCode: 3 }, extra: {} } } }));
jest.mock('../../native/config', () => ({ config: { local: false } }));
let mockInstall: string | null = null;
jest.mock('../../native/install', () => ({ installId: () => mockInstall }));

beforeEach(() => { jest.clearAllMocks(); mockInstall = null; mockApi.mockResolvedValue({ ok: true }); });

it('records a signed-in launch with the app version and where the build came from', async () => {
  mockSession = { token: 't', user: { id: 1, email: 'a@b.ru' } };
  await render(<AppVisit />);
  expect(mockApi).toHaveBeenCalledWith('/mobile/visit', expect.any(Function), { method: 'POST', body: { app_version: '0.2.0 (3)', source: 'google' } });
});

it('records a launch without an account by its install, so the admin sees every phone', async () => {
  mockSession = null;
  mockInstall = 'a83e3d46-0433-4965-a4e4-5d1b7c2f9e10';
  await render(<AppVisit />);
  expect(mockApi).toHaveBeenCalledWith('/mobile/visit', expect.any(Function),
    { method: 'POST', body: { app_version: '0.2.0 (3)', source: 'google', install_id: 'a83e3d46-0433-4965-a4e4-5d1b7c2f9e10' } });
});

it('sends nothing for a guest when the build cannot name its install', async () => {
  mockSession = null;
  mockInstall = null;
  await render(<AppVisit />);
  expect(mockApi).not.toHaveBeenCalled();
});
