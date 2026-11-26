import { beforeEach, expect, it, jest } from '@jest/globals';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ApiError } from '../../native/http';
import { VkProfileLink } from '../VkProfileLink';

const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
const mockCode = jest.fn<() => Promise<unknown>>();
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru, api: mockApi }) }));
jest.mock('../../native/vkSignIn', () => ({
  ...jest.requireActual<typeof import('../../native/vkSignIn')>('../../native/vkSignIn'),
  requestVkCode: () => mockCode(),
}));
const mockCredential = jest.fn<() => Promise<string | null>>();
jest.mock('../../native/googleSignIn', () => ({
  isGoogleChallenge: (v: unknown) => !!v && typeof v === 'object' && typeof (v as { nonce?: unknown }).nonce === 'string',
  NativeGoogleError: class extends Error { reason = 'failed'; },
  requestGoogleCredential: () => mockCredential(),
}));
const googleChallenge = { challenge: 'g'.repeat(43), nonce: 'n'.repeat(43), client_id: '123-client.apps.googleusercontent.com' };
const challenge = { challenge: 'c'.repeat(43), url: 'https://id.vk.ru/authorize?x=1', params: { redirect_uri: 'vk54915115://vk.ru/blank.html' } };
const linked = { name: 'Сергей Бородаенко', url: 'https://vk.com/id18343649', avatar: null };

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.mockImplementation(async (path: string) => path === '/mobile/auth/vk/config' ? { enabled: true }
    : path === '/mobile/auth/vk/link' ? challenge : { token: 'native-token', user: { id: 5, email: 'person@mail.ru' } });
  mockCode.mockResolvedValue({ state: 's', code: 'c', device_id: 'd' });
});

it('links VK ID to the open account through the VK window and reloads the profile', async () => {
  const changed = jest.fn();
  await render(<VkProfileLink vk={null} hasPassword onChange={changed} />);
  expect(screen.getByTestId('profile-vk-state')).toHaveTextContent('Вход в один клик через VK ID');
  await fireEvent.press(await screen.findByTestId('profile-vk-link'));
  await waitFor(() => expect(changed).toHaveBeenCalled());
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/vk/link', expect.any(Function), { method: 'POST', body: {} });
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/vk', expect.any(Function), { method: 'POST', anonymous: true,
    body: { challenge: challenge.challenge, state: 's', code: 'c', device_id: 'd' } });
});

it('names the linked page and unlinks after a confirmation', async () => {
  const changed = jest.fn();
  const confirm = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => { void buttons?.[1]?.onPress?.(); });
  await render(<VkProfileLink vk={linked} hasPassword={false} onChange={changed} />);
  expect(screen.getByTestId('profile-vk-state')).toHaveTextContent('Привязан к странице Сергей Бородаенко');
  expect(screen.queryByText(/Забыли пароль/)).toBeNull();
  await fireEvent.press(screen.getByTestId('profile-vk-unlink'));
  await waitFor(() => expect(changed).toHaveBeenCalled());
  expect(confirm).toHaveBeenCalledWith('Отвязать VK ID? Войти через VK в этот аккаунт будет нельзя.', undefined, expect.any(Array));
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/vk/link', expect.any(Function), { method: 'DELETE' });
});

it('closing the VK window changes nothing; a VK ID of another account is refused as the server says', async () => {
  const changed = jest.fn();
  mockCode.mockResolvedValueOnce(null);
  await render(<VkProfileLink vk={null} hasPassword onChange={changed} />);
  await fireEvent.press(await screen.findByTestId('profile-vk-link'));
  await waitFor(() => expect(mockCode).toHaveBeenCalled());
  expect(changed).not.toHaveBeenCalled();
  mockApi.mockImplementation(async (path: string) => {
    if (path === '/mobile/auth/vk/config') return { enabled: true };
    if (path === '/mobile/auth/vk/link') return challenge;
    throw new ApiError(409, 'Этот VK ID уже привязан к другому аккаунту.', { code: 'vk_taken' });
  });
  await fireEvent.press(screen.getByTestId('profile-vk-link'));
  expect(await screen.findByTestId('profile-vk-error')).toHaveTextContent('Этот VK ID уже привязан к другому аккаунту.');
  expect(changed).not.toHaveBeenCalled();
});

it('has nothing to offer while the server has no Android VK ID application and nothing is linked', async () => {
  mockApi.mockResolvedValue({ enabled: false });
  await render(<VkProfileLink vk={null} hasPassword onChange={jest.fn()} />);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/mobile/auth/vk/config', expect.any(Function), { anonymous: true }));
  expect(screen.queryByTestId('profile-vk')).toBeNull();
});

it('links Google to the open account where the server offers it and reloads the profile', async () => {
  const changed = jest.fn();
  mockCredential.mockResolvedValue('google-id-token');
  mockApi.mockImplementation(async (path: string) => path === '/mobile/auth/google/config' ? { enabled: true, client_id: googleChallenge.client_id }
    : path === '/mobile/auth/google/link/challenge' ? googleChallenge : path === '/mobile/auth/vk/config' ? { enabled: true } : { ok: true });
  await render(<VkProfileLink vk={null} google={null} onChange={changed} />);
  expect(await screen.findByTestId('profile-google-state')).toHaveTextContent('Вход в один клик через Google');
  await fireEvent.press(await screen.findByTestId('profile-google-link'));
  await waitFor(() => expect(changed).toHaveBeenCalled());
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/google/link', expect.any(Function),
    { method: 'POST', body: { credential: 'google-id-token', challenge: googleChallenge.challenge } });
});

it('shows a linked Google with its address and unlinks it after a confirmation, even where linking is off', async () => {
  const changed = jest.fn();
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => { void buttons?.[1]?.onPress?.(); });
  mockApi.mockImplementation(async (path: string) => path === '/mobile/auth/google/config' ? { enabled: false, client_id: null } : { ok: true });
  await render(<VkProfileLink vk={null} google={{ email: 'person@mail.ru' }} onChange={changed} />);
  expect(screen.getByTestId('profile-google-state')).toHaveTextContent('Привязан к person@mail.ru');
  await fireEvent.press(screen.getByTestId('profile-google-unlink'));
  await waitFor(() => expect(changed).toHaveBeenCalled());
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/google/link', expect.any(Function), { method: 'DELETE' });
});

it('in Russia an unlinked Google is not offered at all', async () => {
  mockApi.mockImplementation(async (path: string) => path === '/mobile/auth/google/config' ? { enabled: false, client_id: null } : { enabled: true });
  await render(<VkProfileLink vk={null} google={null} onChange={jest.fn()} />);
  await screen.findByTestId('profile-vk-state');
  expect(screen.queryByTestId('profile-google')).toBeNull();
});

it('after a refused link reloads the profile, which may already show another Google', async () => {
  const changed = jest.fn();
  mockCredential.mockResolvedValue('google-id-token');
  const { ApiError: Refusal } = jest.requireActual<typeof import('../../native/http')>('../../native/http');
  mockApi.mockImplementation(async (path: string, _guard: unknown, options?: unknown) => {
    if (path === '/mobile/auth/google/config') return { enabled: true, client_id: googleChallenge.client_id };
    if (path === '/mobile/auth/google/link/challenge') return googleChallenge;
    if (path === '/mobile/auth/google/link' && (options as { method?: string })?.method === 'POST')
      throw new Refusal(409, 'Этот аккаунт уже привязан к другому аккаунту Google.');
    return { enabled: true };
  });
  await render(<VkProfileLink vk={null} google={null} onChange={changed} />);
  await fireEvent.press(await screen.findByTestId('profile-google-link'));
  expect(await screen.findByTestId('profile-google-error')).toHaveTextContent('Этот аккаунт уже привязан к другому аккаунту Google.');
  expect(changed).toHaveBeenCalled();
});
