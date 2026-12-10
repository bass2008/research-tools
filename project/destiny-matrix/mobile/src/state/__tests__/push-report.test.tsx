import { beforeEach, expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';
import { PushRegistration } from '../../state/Push';
import { ApiError } from '../../native/http';

const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
jest.mock('../../state/AppState', () => ({ useApp: () => ({ session: { token: 't', user: { id: 1 } }, api: mockApi, ready: true, locale: 'ru' }) }));
jest.mock('../../state/unread', () => ({ refreshUnread: () => undefined }));
const mockToken = jest.fn<() => Promise<string>>();
jest.mock('../../native/push', () => ({ onPush: () => () => undefined, pushProvider: () => 'fcm', pushProject: () => 'p',
  pushAvailable: async () => true, pushToken: () => mockToken(), deletePushToken: async () => undefined }));
jest.mock('../../native/cache', () => ({ readDeviceData: async () => true, writeDeviceData: async () => undefined }));
const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));

beforeEach(() => { jest.clearAllMocks(); });

it('a token the phone did not give is reported', async () => {
  mockToken.mockRejectedValue(new Error('SERVICE_NOT_AVAILABLE'));
  await render(<PushRegistration />);
  await waitFor(() => expect(mockToken).toHaveBeenCalled());
  await new Promise(r => setTimeout(r, 20));
  expect(mockApi).not.toHaveBeenCalled();
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaPushFailed token | push']);
});

it('a token the server refused is reported with the status', async () => {
  mockToken.mockResolvedValue('tok');
  mockApi.mockRejectedValue(new ApiError(422, 'Проверьте данные.'));
  await render(<PushRegistration />);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/mobile/push-token', expect.any(Function), expect.anything()));
  await new Promise(r => setTimeout(r, 20));
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaPushFailed register_422 | push']);
});
