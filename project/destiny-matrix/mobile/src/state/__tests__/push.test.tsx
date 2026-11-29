import { beforeEach, expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';
import { PushRegistration } from '../Push';

const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
let mockSession: Record<string, unknown> | null = null;
let mockLocale = 'ru';
jest.mock('../AppState', () => ({ useApp: () => ({ session: mockSession, api: mockApi, ready: true, locale: mockLocale }) }));
let mockProvider = 'rustore';
const mockDelete = jest.fn(async () => undefined);
let mockPush: (() => void) | null = null;
const mockRefreshUnread = jest.fn();
jest.mock('../unread', () => ({ refreshUnread: () => mockRefreshUnread() }));
jest.mock('../../native/push', () => ({ onPush: (listener: () => void) => { mockPush = listener; return () => { mockPush = null; }; },
  pushProvider: () => mockProvider, pushProject: () => 'projectAAAA1111', pushAvailable: async () => !!mockProvider,
  pushToken: async () => 'phone-token-1', deletePushToken: () => mockDelete() }));
jest.mock('../../native/cache', () => ({ readDeviceData: async () => true, writeDeviceData: async () => undefined }));

const SIGNED = { token: 't', user: { id: 1, email: 'a@b.ru' } };
beforeEach(() => { jest.clearAllMocks(); mockProvider = 'rustore'; mockLocale = 'ru'; mockApi.mockResolvedValue({ ok: true }); });

it.each(['rustore', 'fcm'])('gives the phone to the account signed in here, in the app’s language, and takes it off on signing out (%s)', async provider => {
  mockProvider = provider;
  mockSession = SIGNED;
  const view = await render(<PushRegistration />);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/mobile/push-token', expect.any(Function), { method: 'POST',
    body: { provider, project: 'projectAAAA1111', token: 'phone-token-1', locale: 'ru', time_zone: expect.any(String) } }));
  mockSession = null;
  await view.rerender(<PushRegistration />);
  expect(mockApi).toHaveBeenLastCalledWith('/mobile/push-token/delete', expect.any(Function),
    { method: 'POST', body: { token: 'phone-token-1' }, anonymous: true });
  expect(mockDelete).toHaveBeenCalledTimes(1);
});

it('a build without pushes, or a guest, registers nothing', async () => {
  mockSession = null;
  await render(<PushRegistration />);
  mockProvider = '';
  mockSession = SIGNED;
  await render(<PushRegistration />);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(mockApi).not.toHaveBeenCalled();
  expect(mockDelete).not.toHaveBeenCalled();
});

it('a push makes the bell ask the server again', async () => {
  mockSession = null;
  const view = await render(<PushRegistration />);
  mockPush?.();
  expect(mockRefreshUnread).toHaveBeenCalledTimes(1);
  await view.unmount();
  expect(mockPush).toBeNull();
});
