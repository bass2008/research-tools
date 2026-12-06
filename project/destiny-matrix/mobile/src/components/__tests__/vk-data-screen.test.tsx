import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import VkData from '../../app/vk-data';

const mockDismissTo = jest.fn(), mockSaveMe = jest.fn<(value: unknown) => Promise<void>>();
let mockSession: unknown = null;
const mockAuthenticate = jest.fn(async (value: unknown) => { mockSession = value; });
const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ router: { dismissTo: (...args: unknown[]) => mockDismissTo(...args) }, useLocalSearchParams: () => mockParams }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', api: mockApi, session: mockSession, authenticate: mockAuthenticate }) }));
jest.mock('../AppLink', () => ({ useNavigate: () => jest.fn() }));
const mockTrackAuth = jest.fn();
jest.mock('../../native/analytics', () => ({ trackAuth: (...args: unknown[]) => mockTrackAuth(...args) }));
jest.mock('../../state/Me', () => ({ useMe: () => ({ saveMe: mockSaveMe }) }));
jest.mock('../ui', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text, TextInput, View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Page: ({ children }: { children?: import('react').ReactNode }) => React.createElement(View, null, children),
    Body: ({ children }: { children?: import('react').ReactNode }) => React.createElement(Text, null, children),
    Action: ({ testID, title, onPress, disabled }: { testID: string; title: string; onPress: () => void; disabled?: boolean }) =>
      React.createElement(Pressable, { testID, onPress, disabled }, React.createElement(Text, null, title)),
    Field: ({ testID, value, onChangeText }: { testID: string; value: string; onChangeText: (v: string) => void }) =>
      React.createElement(TextInput, { testID, value, onChangeText }),
    fonts: { body: 'x', bold: 'x' }, styles: { error: {} },
  };
});
jest.mock('../lux', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { LuxCard: ({ children }: { children?: import('react').ReactNode }) => React.createElement(View, null, children) };
});
beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { birth: '1993-03-31', sex: 'f', next: '/account' }; mockSession = { token: 'old', user: { id: 5 } };
  mockSaveMe.mockResolvedValue(); mockApi.mockResolvedValue({ id: 5, product: 'personal' });
});

it('saves the VK date as «Моя дата», creates the chart and opens the destination', async () => {
  await render(<VkData />);
  expect(screen.getByText(/31 марта 1993 · женщина/)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
  expect(mockSaveMe).toHaveBeenCalledWith({ birth: '1993-03-31', sex: 'f' });
  expect(mockApi).toHaveBeenCalledWith('/readings', expect.any(Function), { method: 'POST',
    body: { product: 'personal', inputs: { birth: '1993-03-31', sex: 'f' } } });
});

it('the chart box does not depend on the date box: the chart is made without keeping «Моя дата»', async () => {
  await render(<VkData />);
  await fireEvent.press(screen.getByTestId('vk-data-save'));
  expect(screen.getByTestId('vk-data-create').props.accessibilityState).toEqual({ checked: true, disabled: false });
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
  expect(mockSaveMe).not.toHaveBeenCalled();
  expect(mockApi).toHaveBeenCalledWith('/readings', expect.any(Function), { method: 'POST',
    body: { product: 'personal', inputs: { birth: '1993-03-31', sex: 'f' } } });
});

it('saves the date alone when the chart box is cleared', async () => {
  await render(<VkData />);
  await fireEvent.press(screen.getByTestId('vk-data-create'));
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalled());
  expect(mockSaveMe).toHaveBeenCalled();
  expect(mockApi).not.toHaveBeenCalled();
});

it('without a usable date it goes on to the destination', async () => {
  mockParams = { birth: '31.03', sex: 'f', next: '/account' };
  await render(<VkData />);
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
});

const ticket = 't'.repeat(40);
const fresh = { token: 'vk-token', user: { id: 9, email: 'sergey@vk.com' } };
const replying = (reply: unknown) => mockApi.mockImplementation(async (path: string) =>
  path === '/mobile/auth/vk/email' ? reply : { id: 5, product: 'personal' });

it('a new person takes the VK address, keeps the VK date and gets the chart on one screen', async () => {
  mockSession = null; mockParams = { ticket, email: 'sergey@vk.com', birth: '1993-03-31', sex: 'f', next: '/account' };
  replying(fresh);
  await render(<VkData />);
  expect(screen.getByTestId('vk-email-choice-vk')).toHaveTextContent(/sergey@vk\.com/);
  expect(screen.queryByTestId('vk-email-input')).toBeNull();
  expect(screen.getByText(/31 марта 1993 · женщина/)).toBeTruthy();
  expect(screen.queryByTestId('vk-data-skip')).toBeNull();
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/vk/email', expect.any(Function), { method: 'POST', anonymous: true,
    body: { ticket, email: 'sergey@vk.com', save_birth: true, create_matrix: true } });
  expect(mockAuthenticate).toHaveBeenCalledWith(fresh);
  expect(mockSaveMe).toHaveBeenCalledWith({ birth: '1993-03-31', sex: 'f' });
  expect(mockApi).toHaveBeenCalledWith('/readings', expect.any(Function), { method: 'POST',
    body: { product: 'personal', inputs: { birth: '1993-03-31', sex: 'f' } } });
  // the date is saved only once the account exists, not into the anonymous phone storage
  expect(mockAuthenticate.mock.invocationCallOrder[0]).toBeLessThan(mockSaveMe.mock.invocationCallOrder[0]);
});

it('another address keeps the VK date boxes and sends their choice with the letter', async () => {
  mockSession = null; mockParams = { ticket, email: 'sergey@vk.com', birth: '1993-03-31', sex: 'f', next: '/account' };
  replying({ ok: true, verification_sent: true, email: 'zendor@mail.ru' });
  await render(<VkData />);
  await fireEvent.press(screen.getByTestId('vk-email-choice-other'));
  expect(screen.getByTestId('vk-data-save')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('vk-data-save'));
  expect(screen.getByTestId('vk-data-continue')).toBeDisabled();
  await fireEvent.changeText(screen.getByTestId('vk-email-input'), ' zendor@mail.ru ');
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  expect(await screen.findByText(/zendor@mail\.ru/)).toBeTruthy();
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/vk/email', expect.any(Function), { method: 'POST', anonymous: true,
    body: { ticket, email: 'zendor@mail.ru', save_birth: false, create_matrix: true } });
  expect(mockAuthenticate).not.toHaveBeenCalled();
  expect(mockDismissTo).not.toHaveBeenCalled();
});

it('VK without email asks for the address right away', async () => {
  mockSession = null; mockParams = { ticket, email: '', next: '/account' };
  replying({ ok: true, verification_sent: true, email: 'new@yandex.ru' });
  await render(<VkData />);
  expect(screen.queryByTestId('vk-email-choice-vk')).toBeNull();
  await fireEvent.changeText(screen.getByTestId('vk-email-input'), 'new@yandex.ru');
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  expect(await screen.findByText(/new@yandex\.ru/)).toBeTruthy();
  expect(mockAuthenticate).not.toHaveBeenCalled();
});

it('a typed address already linked meanwhile signs in and applies the ticked VK date', async () => {
  mockSession = null; mockParams = { ticket, email: '', birth: '1993-03-31', sex: 'f', next: '/account' };
  replying(fresh);
  await render(<VkData />);
  await fireEvent.changeText(screen.getByTestId('vk-email-input'), 'new@yandex.ru');
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
  expect(mockAuthenticate).toHaveBeenCalledWith(fresh);
  expect(mockSaveMe).toHaveBeenCalledWith({ birth: '1993-03-31', sex: 'f' });
});

it('the address of an existing account waits for the letter and signs nobody in', async () => {
  mockSession = null; mockParams = { ticket, email: '', birth: '1993-03-31', sex: 'f', next: '/account' };
  replying({ ok: true, verification_sent: true, email: 'owner@yandex.ru' });
  await render(<VkData />);
  await fireEvent.changeText(screen.getByTestId('vk-email-input'), 'owner@yandex.ru');
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  expect(await screen.findByText(/owner@yandex\.ru/)).toBeTruthy();
  expect(mockAuthenticate).not.toHaveBeenCalled();
  expect(mockSaveMe).not.toHaveBeenCalled();
  expect(mockDismissTo).not.toHaveBeenCalled();
});

it('shows the server refusal on the screen and lets try again', async () => {
  mockSession = null; mockParams = { ticket, email: '', next: '/account' };
  const { ApiError } = jest.requireActual<typeof import('../../native/http')>('../../native/http');
  mockApi.mockRejectedValueOnce(new ApiError(400, 'Срок входа через VK ID истёк. Нажмите кнопку VK ID ещё раз.', {}));
  await render(<VkData />);
  await fireEvent.changeText(screen.getByTestId('vk-email-input'), 'new@yandex.ru');
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  expect(await screen.findByText('Срок входа через VK ID истёк. Нажмите кнопку VK ID ещё раз.')).toBeTruthy();
  expect(mockDismissTo).not.toHaveBeenCalled();
});

it('a new person takes the offer by continuing, a signed-in one sees no note', async () => {
  mockSession = null; mockParams = { ticket, email: 'sergey@vk.com', next: '/account' };
  await render(<VkData />);
  expect(screen.getByTestId('vk-data-accept')).toHaveTextContent('Продолжая, вы принимаете оферту и политику обработки персональных данных.');
  expect(screen.queryByTestId('vk-data-consent')).toBeNull();
  mockParams = { birth: '1993-03-31', sex: 'f', next: '/account' };
  await render(<VkData />);
  expect(screen.queryByTestId('vk-data-accept')).toBeNull();
});

it('the sent screen signs in by itself once the letter is opened elsewhere, without applying the date again', async () => {
  jest.useFakeTimers();
  try {
    mockSession = null; mockParams = { ticket, email: '', birth: '1993-03-31', sex: 'f', next: '/account' };
    let opened = false;
    mockApi.mockImplementation(async (path: string, _guard: unknown, options?: unknown) => {
      if (path === '/mobile/auth/vk/email') return { ok: true, verification_sent: true, email: 'new@yandex.ru', wait: 'w'.repeat(43) };
      if (path === '/mobile/auth/wait') {
        expect(options).toEqual({ method: 'POST', anonymous: true, body: { wait: 'w'.repeat(43) } });
        return opened ? fresh : { waiting: true };
      }
      return { id: 5, product: 'personal' };
    });
    await render(<VkData />);
    await fireEvent.changeText(screen.getByTestId('vk-email-input'), 'new@yandex.ru');
    await fireEvent.press(screen.getByTestId('vk-data-continue'));
    expect(await screen.findByText(/new@yandex\.ru/)).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(mockAuthenticate).not.toHaveBeenCalled();
    opened = true;
    await act(async () => { jest.advanceTimersByTime(3000); });
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
    expect(mockAuthenticate).toHaveBeenCalledWith(fresh);
    expect(mockSaveMe).not.toHaveBeenCalled();
    expect(mockApi.mock.calls.filter(call => call[0] === '/readings')).toHaveLength(0);
  } finally {
    jest.useRealTimers();
  }
});

it('the account the VK address opens is a sign-up, the one already linked a sign-in', async () => {
  mockSession = null; mockParams = { ticket, email: 'sergey@vk.com', next: '/account' };
  replying({ ...fresh, created: true });
  await render(<VkData />);
  await fireEvent.press(screen.getByTestId('vk-data-continue'));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
  expect(mockTrackAuth).toHaveBeenCalledWith('vk', { ...fresh, created: true });
});

it('the letter to a new address counts a sign-up once it opens the account', async () => {
  jest.useFakeTimers();
  try {
    mockSession = null; mockParams = { ticket, email: '', next: '/account' };
    mockApi.mockImplementation(async (path: string) => path === '/mobile/auth/vk/email'
      ? { ok: true, verification_sent: true, email: 'new@yandex.ru', wait: 'w'.repeat(43), new_account: true }
      : path === '/mobile/auth/wait' ? fresh : { id: 5, product: 'personal' });
    await render(<VkData />);
    await fireEvent.changeText(screen.getByTestId('vk-email-input'), 'new@yandex.ru');
    await fireEvent.press(screen.getByTestId('vk-data-continue'));
    await act(async () => { jest.advanceTimersByTime(3000); });
    await waitFor(() => expect(mockTrackAuth).toHaveBeenCalledWith('vk', fresh, true));
  } finally {
    jest.useRealTimers();
  }
});
