import { beforeEach, expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';
import MailLogin from '../../app/mail-login';

let mockParams: { token?: string; next?: string };
const mockApi = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockAuthenticate = jest.fn(async (_value: unknown) => {});
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (...a: unknown[]) => mockReplace(...a) }, useLocalSearchParams: () => mockParams }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (_ru: string, en: string) => en,
  api: (...args: unknown[]) => mockApi(...args), authenticate: mockAuthenticate }) }));

const session = { token: 'letter-session', user: { id: 7, email: 'person@mail.ru' } };
beforeEach(() => { jest.clearAllMocks(); mockApi.mockResolvedValue(session); });

it('signs in with the letter token and opens the page of the letter', async () => {
  mockParams = { token: 'mail-login-token', next: '/report?id=30' };
  await render(<MailLogin />);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/report?id=30'));
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/mail-login', expect.any(Function), { method: 'POST', anonymous: true, body: { token: 'mail-login-token' } });
  expect(mockAuthenticate).toHaveBeenCalledWith(session);
});

it('a stale link still opens the page, as on the site; a foreign address opens Today', async () => {
  mockApi.mockRejectedValue(new Error('The sign-in link has expired'));
  mockParams = { token: 'stale-token', next: '//evil.example/x' };
  await render(<MailLogin />);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  expect(mockAuthenticate).not.toHaveBeenCalled();
});
