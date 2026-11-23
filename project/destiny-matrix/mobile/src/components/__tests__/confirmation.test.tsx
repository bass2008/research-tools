import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Confirm from '../../app/account/confirm';

let mockParams: { token?: string; kind?: string };
const mockApi = jest.fn<(...args: unknown[]) => Promise<Record<string, unknown>>>();
const mockLogout = jest.fn<() => Promise<void>>();
const mockDismissTo = jest.fn(), mockReplace = jest.fn(), mockSaveMe = jest.fn<(value: unknown) => Promise<void>>();
let mockSession: unknown = null;
const mockAuthenticate = jest.fn(async (value: unknown) => { mockSession = value; });
jest.mock('expo-router', () => ({ router: { push: jest.fn(), dismissTo: (...a: unknown[]) => mockDismissTo(...a), replace: (...a: unknown[]) => mockReplace(...a) },
  useLocalSearchParams: () => mockParams }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (_ru: string, en: string) => en,
  api: (...args: unknown[]) => mockApi(...args), logout: () => mockLogout(), setLocale: jest.fn(),
  session: mockSession, authenticate: mockAuthenticate }) }));
jest.mock('../../state/Me', () => ({ useMe: () => ({ saveMe: mockSaveMe }) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks(); mockApi.mockReset(); mockLogout.mockResolvedValue(); mockSaveMe.mockResolvedValue(); mockSession = null;
  mockParams = { kind: 'change_email', token: 'old-address-token' };
});

it('confirms both sequential email-change links when the router reuses the screen', async () => {
  mockApi.mockResolvedValueOnce({ changed: false }).mockResolvedValueOnce({ changed: true });
  const view = await render(<Confirm />);
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm address' }));
  await screen.findByText('Address confirmed. Confirmation of the other address is still required.');
  expect(mockLogout).not.toHaveBeenCalled();
  mockParams = { kind: 'change_email', token: 'new-address-token' };
  await view.rerender(<Confirm />);
  expect(screen.queryByText('Address confirmed. Confirmation of the other address is still required.')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm address' }));
  await screen.findByText('Email changed. Sign in with the new address.');
  expect(mockApi.mock.calls.map(call => call[2])).toEqual([
    { method: 'POST', anonymous: true, body: { kind: 'change_email', token: 'old-address-token' } },
    { method: 'POST', anonymous: true, body: { kind: 'change_email', token: 'new-address-token' } },
  ]);
  expect(mockLogout).toHaveBeenCalledTimes(1);
});

it('resets the completed confirmation when the kind changes', async () => {
  mockApi.mockResolvedValue({ verified: true });
  mockParams = { kind: 'verify_email', token: 'token' };
  const view = await render(<Confirm />);
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm address' }));
  await screen.findByText('Email verified.');
  mockParams = { kind: 'change_email', token: 'token' };
  await view.rerender(<Confirm />);
  expect(screen.getByRole('button', { name: 'Confirm address' })).toBeTruthy();
  expect(screen.queryByText('Email verified.')).toBeNull();
});

it('does not apply a late response from the first link to the second link', async () => {
  let finishFirst!: (value: Record<string, unknown>) => void;
  mockApi.mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }));
  const view = await render(<Confirm />);
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm address' }));
  await waitFor(() => expect(mockApi).toHaveBeenCalledTimes(1));
  mockParams = { kind: 'change_email', token: 'new-address-token' };
  await view.rerender(<Confirm />);
  await act(async () => { finishFirst({ changed: false }); });
  expect(screen.getByRole('button', { name: 'Confirm address' })).toBeTruthy();
  expect(screen.queryByText('Address confirmed. Confirmation of the other address is still required.')).toBeNull();
});

const vkSession = (extra: Record<string, unknown>) => ({ token: 'vk-token', user: { id: 9, email: 'new@yandex.ru' }, ...extra });

it('the VK letter applies the date choice made on the form: no second form', async () => {
  mockParams = { kind: 'vk_link', token: 'letter-token' };
  mockApi.mockResolvedValue(vkSession({ vk_apply: { birth: '1993-03-31', sex: 'f', save: false, create: true } }));
  await render(<Confirm />);
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in with VK ID' }));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/account'));
  expect(mockAuthenticate).toHaveBeenCalled();
  expect(mockSaveMe).not.toHaveBeenCalled();
  expect(mockApi).toHaveBeenCalledWith('/readings', expect.any(Function), { method: 'POST',
    body: { product: 'personal', inputs: { birth: '1993-03-31', sex: 'f' } } });
  expect(mockReplace).not.toHaveBeenCalled();
});

it('the VK letter without a form choice still offers the date on its own screen', async () => {
  mockParams = { kind: 'vk_link', token: 'letter-token' };
  mockApi.mockResolvedValue(vkSession({ vk_birth: { birth: '1993-03-31', sex: 'm' } }));
  await render(<Confirm />);
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in with VK ID' }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/vk-data', params: { birth: '1993-03-31', sex: 'm', next: '/account' } }));
  expect(mockSaveMe).not.toHaveBeenCalled();
});
