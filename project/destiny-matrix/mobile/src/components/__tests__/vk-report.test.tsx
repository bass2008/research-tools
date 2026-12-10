import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { VkIdSignIn } from '../../components/VkIdSignIn';

const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru, api: mockApi }) }));
jest.mock('../../components/AppLink', () => ({ useNavigate: () => jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
const mockAuth = jest.fn<() => Promise<unknown>>();
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: () => mockAuth(), maybeCompleteAuthSession: jest.fn() }));
const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
const challenge = { challenge: 'c'.repeat(43), url: 'https://id.vk.ru/authorize?x=1', params: { redirect_uri: 'vk54915115://vk.ru/blank.html' } };
const run = async (op: () => Promise<void>) => { await op(); };

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.mockImplementation(async (path: string) => path === '/mobile/auth/vk/config' ? { enabled: true } : challenge);
});

it('VK returns an error instead of a code: Hawk hears the code VK gave', async () => {
  mockAuth.mockResolvedValue({ type: 'success', url: 'vk54915115://vk.ru/blank.html?error=server_error&state=s' });
  await render(<VkIdSignIn next="/account" disabled={false} run={run} onAuthenticated={jest.fn<() => Promise<void>>()} />);
  await fireEvent.press(await screen.findByTestId('vk-sign-in'));
  expect(await screen.findByTestId('vk-sign-in-error')).toHaveTextContent('Не получилось войти через VK ID. Попробуйте ещё раз.');
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaVkSignInFailed server_error | vk_sign_in']);
});

it('the browser cannot open the VK page: Hawk hears it', async () => {
  mockAuth.mockRejectedValue(new Error('No browser'));
  await render(<VkIdSignIn next="/account" disabled={false} run={run} onAuthenticated={jest.fn<() => Promise<void>>()} />);
  await fireEvent.press(await screen.findByTestId('vk-sign-in'));
  expect(await screen.findByTestId('vk-sign-in-error')).toHaveTextContent('Не получилось войти через VK ID. Попробуйте ещё раз.');
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaVkSignInFailed browser | vk_sign_in']);
});
