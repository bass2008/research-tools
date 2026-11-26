import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AuthForm } from '../AuthForm';
import { authHref } from '../../native/authReturn';
import { isSession, isUser, type Session } from '../../native/contracts';

let mockParams: Record<string, string>;
let mockGoogleSession: Session;
const mockPush = jest.fn(), mockDismissTo = jest.fn();
const mockApi = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockAuthenticate = jest.fn<(session: Session) => Promise<void>>();
const signedIn: Session = { token: 'arcana-session', user: { id: 7, email: 'member@gmail.com' } };
const target = '/purchase?product=pair&a=1987-06-14&b=1992-08-12';
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args), dismissTo: (...args: unknown[]) => mockDismissTo(...args),
    replace: (...args: unknown[]) => mockReplace(...args) },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../../state/AppState', () => ({ useApp: () => ({
  locale: 'ru', t: (ru: string) => ru, api: mockApi, authenticate: mockAuthenticate, setLocale: jest.fn(),
}) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
const mockRemember = jest.fn();
jest.mock('../../native/signupReturn', () => ({ rememberSignupReturn: (path: string) => mockRemember(path) }));
jest.mock('../VkIdSignIn', () => ({ VkIdSignIn: () => null }));
jest.mock('../../native/useGoogleAvailable', () => ({ useGoogleAvailable: (active: boolean) => active }));
jest.mock('../GoogleSignIn', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  return { GoogleSignIn: ({ disabled, run, onAuthenticated }: {
    disabled: boolean; run: (operation: () => Promise<void>) => Promise<void>;
    onAuthenticated: (session: Session) => Promise<void>;
  }) => React.createElement(Pressable, { testID: 'google-sign-in', disabled,
    onPress: () => run(() => onAuthenticated(mockGoogleSession)) }) };
});
beforeEach(() => {
  jest.clearAllMocks(); mockParams = { returnTo: target };
  mockGoogleSession = signedIn;
  mockApi.mockResolvedValue(signedIn); mockAuthenticate.mockResolvedValue();
});

it.each([false, true])('persists the Google session and respects restore-only=%s before navigation', async restoring => {
  if (restoring) mockGoogleSession = { ...signedIn, deletion: {
    requested_at: '2026-11-09T12:00:00Z', delete_at: '2026-12-09T12:00:00Z', renewal_cancellation: 'complete',
  } };
  await render(<AuthForm mode="login" />);
  await fireEvent.press(screen.getByTestId('google-sign-in'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith(restoring ? '/settings' : target));
  expect(mockAuthenticate).toHaveBeenCalledWith(mockGoogleSession);
  expect(mockApi).not.toHaveBeenCalled();
});

it.each(['login', 'register'] as const)('returns from %s to the selected pair after the session is persisted', async mode => {
  let persist!: () => void;
  mockAuthenticate.mockImplementationOnce(() => new Promise<void>(resolve => { persist = resolve; }));
  await render(<AuthForm mode={mode} />);
  await fireEvent.changeText(screen.getByTestId('auth-email'), 'member@gmail.com');
  await fireEvent.changeText(screen.getByTestId('auth-password'), 'correct-password');
  await fireEvent.press(screen.getByTestId('auth-submit'));
  expect(mockApi).toHaveBeenCalledWith(`/mobile/auth/${mode}`, expect.any(Function), {
    method: 'POST', anonymous: true, body: { email: 'member@gmail.com', password: 'correct-password' },
  });
  expect(mockDismissTo).not.toHaveBeenCalled();
  expect(screen.getByTestId('auth-submit').props.accessibilityState.disabled).toBe(true);
  await act(async () => persist());
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith(target));
  expect(mockApi).toHaveBeenCalledTimes(1);
});

it('preserves the intended destination when moving to registration or password recovery', async () => {
  await render(<AuthForm mode="login" />);
  await fireEvent.press(screen.getByRole('link', { name: 'Создать аккаунт' }));
  expect(mockPush).toHaveBeenLastCalledWith(authHref('register', target));
  await fireEvent.press(screen.getByRole('link', { name: 'Забыли пароль?' }));
  expect(mockPush).toHaveBeenLastCalledWith(authHref('forgot', target));
});

it('routes a restore-only session to account recovery even when purchase was requested', async () => {
  mockApi.mockResolvedValue({ ...signedIn, deletion: {
    requested_at: '2026-11-09T12:00:00Z', delete_at: '2026-12-09T12:00:00Z', renewal_cancellation: 'complete',
  } });
  await render(<AuthForm mode="login" />);
  await fireEvent.press(screen.getByTestId('auth-submit'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/settings'));
});

it('does not navigate or authenticate after a failed credential request', async () => {
  mockApi.mockRejectedValue(new Error('Неверный пароль'));
  await render(<AuthForm mode="login" />);
  await fireEvent.press(screen.getByTestId('auth-submit'));
  expect(await screen.findByText('Неверный пароль')).toBeTruthy();
  expect(mockAuthenticate).not.toHaveBeenCalled(); expect(mockDismissTo).not.toHaveBeenCalled();
});

it('ignores an external destination and falls back to the account', async () => {
  mockParams.returnTo = '//example.org/phishing';
  await render(<AuthForm mode="login" />);
  await fireEvent.press(screen.getByTestId('auth-submit'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
});

it('accepts existing sessions and validates the Google-only password capability', () => {
  expect(isSession(signedIn)).toBe(true);
  expect(isSession({ ...signedIn, user: { ...signedIn.user, has_password: false } })).toBe(true);
  expect(isSession({ ...signedIn, user: { ...signedIn.user, has_password: 'false' } })).toBe(false);
  expect(isUser({ user: { ...signedIn.user, has_password: 'false' }, access: {} })).toBe(false);
});

it.each(['login', 'register'] as const)('%s takes the offer by continuing: no consent box, the note under the button', async mode => {
  await render(<AuthForm mode={mode} />);
  expect(screen.queryByTestId('auth-consent')).toBeNull();
  expect(screen.getByTestId('auth-accept')).toHaveTextContent('Продолжая, вы принимаете оферту и политику обработки персональных данных.');
});

it('ends a registration with the letter: no session until its link is opened', async () => {
  mockApi.mockResolvedValueOnce({ ok: true, verification_sent: true, email: 'new@gmail.com' });
  await render(<AuthForm mode="register" />);
  await fireEvent.changeText(screen.getByTestId('auth-email'), 'New@gmail.com');
  await fireEvent.changeText(screen.getByTestId('auth-password'), 'new-password');
  await fireEvent.press(screen.getByTestId('auth-submit'));
  await waitFor(() => expect(screen.getByTestId('signup-sent')).toHaveTextContent(/Подтвердите почту.*new@gmail\.com/));
  expect(mockAuthenticate).not.toHaveBeenCalled();
  expect(mockDismissTo).not.toHaveBeenCalled();
  expect(screen.queryByTestId('auth-submit')).toBeNull();
});

it.each(['login', 'register'] as const)('offers «Забыли пароль?» on the %s screen', async mode => {
  await render(<AuthForm mode={mode} />);
  expect(screen.getByText('Забыли пароль?')).toBeTruthy();
});

it('a VK sign-in with a birth date and no «Моя дата» opens the «Данные из VK ID» step before the destination', async () => {
  mockGoogleSession = { ...signedIn, vk_birth: { birth: '1993-03-31', sex: 'm' } };
  await render(<AuthForm mode="login" />);
  await fireEvent.press(screen.getByTestId('google-sign-in'));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/vk-data', params: { birth: '1993-03-31', sex: 'm', next: target } }));
  expect(mockDismissTo).not.toHaveBeenCalled();
});

it('the «Подтвердите почту» screen signs in by itself once the registration letter is opened elsewhere', async () => {
  jest.useFakeTimers();
  try {
    let opened = false;
    mockApi.mockImplementation(async (...args: unknown[]) => {
      const [path, , options] = args as [string, unknown, { body?: unknown }];
      if (path === '/mobile/auth/register') return { ok: true, verification_sent: true, email: 'new@gmail.com', wait: 'k'.repeat(43) };
      if (path === '/mobile/auth/wait') {
        expect(options).toEqual({ method: 'POST', anonymous: true, body: { wait: 'k'.repeat(43) } });
        return opened ? signedIn : { waiting: true };
      }
      throw new Error(`unexpected ${path}`);
    });
    await render(<AuthForm mode="register" />);
    await fireEvent.changeText(screen.getByTestId('auth-email'), 'new@gmail.com');
    await fireEvent.changeText(screen.getByTestId('auth-password'), 'new-password');
    await fireEvent.press(screen.getByTestId('auth-submit'));
    await waitFor(() => expect(screen.getByTestId('signup-sent')).toBeTruthy());
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(mockAuthenticate).not.toHaveBeenCalled();
    opened = true;
    await act(async () => { jest.advanceTimersByTime(3000); });
    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledWith(signedIn));
    expect(mockDismissTo).toHaveBeenCalledWith(target);
  } finally {
    jest.useRealTimers();
  }
});

it('a registration from a checkout remembers it: the letter opened in the app returns there, not to the cabinet', async () => {
  mockApi.mockResolvedValueOnce({ ok: true, verification_sent: true, email: 'new@gmail.com' });
  await render(<AuthForm mode="register" />);
  await fireEvent.changeText(screen.getByTestId('auth-email'), 'new@gmail.com');
  await fireEvent.changeText(screen.getByTestId('auth-password'), 'new-password');
  await fireEvent.press(screen.getByTestId('auth-submit'));
  await waitFor(() => expect(mockRemember).toHaveBeenCalledWith(target));
});

it('a sign-in that needs no letter remembers nothing', async () => {
  await render(<AuthForm mode="login" />);
  await fireEvent.changeText(screen.getByTestId('auth-email'), 'member@gmail.com');
  await fireEvent.changeText(screen.getByTestId('auth-password'), 'password');
  await fireEvent.press(screen.getByTestId('auth-submit'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith(target));
  expect(mockRemember).not.toHaveBeenCalled();
});

it('a password reset link signs in with the new password and goes where the person was going', async () => {
  mockParams = { token: 'reset-token-from-letter', returnTo: target };
  await render(<AuthForm mode="reset" />);
  expect(screen.queryByTestId('auth-email')).toBeNull();
  await fireEvent.changeText(screen.getByTestId('auth-password'), 'brand-new-password');
  await fireEvent.press(screen.getByTestId('auth-submit'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith(target));
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/reset/apply', expect.any(Function),
    { method: 'POST', anonymous: true, body: { token: 'reset-token-from-letter', password: 'brand-new-password' } });
  expect(mockAuthenticate).toHaveBeenCalledWith(signedIn);
});

it.each([['a short password', 'Пароль слишком короткий'], ['a broken address', 'Проверьте адрес почты'], ['a taken address', 'Эта почта уже зарегистрирована']])(
  'registration with %s shows the server’s reason and stays on the form', async (_name, reason) => {
  mockApi.mockRejectedValueOnce(new Error(reason));
  await render(<AuthForm mode="register" />);
  await fireEvent.changeText(screen.getByTestId('auth-email'), 'new@gmail.com');
  await fireEvent.changeText(screen.getByTestId('auth-password'), '12');
  await fireEvent.press(screen.getByTestId('auth-submit'));
  expect(await screen.findByText(reason)).toBeTruthy();
  expect(mockAuthenticate).not.toHaveBeenCalled();
  expect(mockDismissTo).not.toHaveBeenCalled();
  expect(screen.getByTestId('auth-submit')).toBeTruthy();
});
