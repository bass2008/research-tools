import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ApiError } from '../../native/http';
import type { Session } from '../../native/contracts';
import { VkIdSignIn } from '../VkIdSignIn';

const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
const mockCode = jest.fn<() => Promise<unknown>>();
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru, api: mockApi }) }));
jest.mock('../../native/vkSignIn', () => ({
  ...jest.requireActual<typeof import('../../native/vkSignIn')>('../../native/vkSignIn'),
  requestVkCode: () => mockCode(),
}));
jest.mock('../AppLink', () => ({ useNavigate: () => jest.fn() }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
const session = { token: 'native-token', user: { id: 5, email: 'person@mail.ru' } } as unknown as Session;
const challenge = { challenge: 'c'.repeat(43), url: 'https://id.vk.ru/authorize?x=1', params: { redirect_uri: 'vk54915115://vk.ru/blank.html' } };
const run = async (operation: () => Promise<void>) => { await operation(); };

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.mockImplementation(async (path: string) => path === '/mobile/auth/vk/config' ? { enabled: true }
    : path === '/mobile/auth/vk/challenge' ? challenge : session);
  mockCode.mockResolvedValue({ state: 's', code: 'c', device_id: 'd' });
});

it('stays hidden until the server has the Android VK ID application', async () => {
  mockApi.mockResolvedValue({ enabled: false });
  await render(<VkIdSignIn next="/account" disabled={false} run={run} onAuthenticated={jest.fn<(s: Session) => Promise<void>>()} />);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/mobile/auth/vk/config', expect.any(Function), { anonymous: true }));
  expect(screen.queryByTestId('vk-sign-in')).toBeNull();
});

it('sends the VK code with its flow key to the server and opens the session', async () => {
  const signedIn = jest.fn<(s: Session) => Promise<void>>().mockResolvedValue();
  await render(<VkIdSignIn next="/account" disabled={false} run={run} onAuthenticated={signedIn} />);
  await fireEvent.press(await screen.findByTestId('vk-sign-in'));
  await waitFor(() => expect(signedIn).toHaveBeenCalledWith(session));
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/vk', expect.any(Function), { method: 'POST', anonymous: true,
    body: { challenge: challenge.challenge, state: 's', code: 'c', device_id: 'd' } });
});

it('closing the VK page signs nobody in and shows nothing', async () => {
  mockCode.mockResolvedValue(null);
  const signedIn = jest.fn<(s: Session) => Promise<void>>();
  await render(<VkIdSignIn next="/account" disabled={false} run={run} onAuthenticated={signedIn} />);
  await fireEvent.press(await screen.findByTestId('vk-sign-in'));
  await waitFor(() => expect(mockCode).toHaveBeenCalled());
  expect(signedIn).not.toHaveBeenCalled();
  expect(screen.queryByTestId('vk-sign-in-error')).toBeNull();
});

it('shows the server refusal as it was worded', async () => {
  mockApi.mockImplementation(async (path: string) => {
    if (path === '/mobile/auth/vk/config') return { enabled: true };
    if (path === '/mobile/auth/vk/challenge') return challenge;
    throw new ApiError(403, 'Администраторы входят только по паролю.', { code: 'vk_password_only' });
  });
  await render(<VkIdSignIn next="/account" disabled={false} run={run} onAuthenticated={jest.fn<(s: Session) => Promise<void>>()} />);
  await fireEvent.press(await screen.findByTestId('vk-sign-in'));
  expect(await screen.findByTestId('vk-sign-in-error')).toHaveTextContent('Администраторы входят только по паролю.');
});

it('a new person or VK without email goes to the «Данные из VK ID» screen with the ticket and the VK data', async () => {
  const signedIn = jest.fn<(s: Session) => Promise<void>>();
  mockApi.mockImplementation(async (path: string) => {
    if (path === '/mobile/auth/vk/config') return { enabled: true };
    if (path === '/mobile/auth/vk/challenge') return challenge;
    throw new ApiError(409, 'Выберите почту.', { code: 'vk_email_required', ticket: 't'.repeat(40), email: 'sergey@vk.com',
      birth: '1993-03-31', sex: 'f' });
  });
  await render(<VkIdSignIn next="/pay/done?order=1" disabled={false} run={run} onAuthenticated={signedIn} />);
  await fireEvent.press(await screen.findByTestId('vk-sign-in'));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: '/vk-data', params: { ticket: 't'.repeat(40),
    email: 'sergey@vk.com', birth: '1993-03-31', sex: 'f', next: '/pay/done?order=1' } }));
  expect(signedIn).not.toHaveBeenCalled();
  expect(screen.queryByTestId('vk-sign-in-error')).toBeNull();
});

it('VK without email and without a birth date passes empty values, not «undefined»', async () => {
  mockApi.mockImplementation(async (path: string) => {
    if (path === '/mobile/auth/vk/config') return { enabled: true };
    if (path === '/mobile/auth/vk/challenge') return challenge;
    throw new ApiError(409, 'VK ID не передал почту.', { code: 'vk_email_required', ticket: 't'.repeat(40), email: null, birth: null, sex: null });
  });
  await render(<VkIdSignIn next="/account" disabled={false} run={run} onAuthenticated={jest.fn<(s: Session) => Promise<void>>()} />);
  await fireEvent.press(await screen.findByTestId('vk-sign-in'));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: '/vk-data',
    params: { ticket: 't'.repeat(40), email: '', birth: '', sex: '', next: '/account' } }));
});
