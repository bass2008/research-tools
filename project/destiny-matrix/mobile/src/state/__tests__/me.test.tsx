import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, render, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';
import { MeProvider, useMe } from '../Me';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn<() => Promise<string | null>>().mockResolvedValue(null),
  setItemAsync: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));
let mockSession: { user: { id: number } } | null = null;
let mockAccount: { items: unknown[]; me: unknown; pair: unknown } = { items: [], me: null, pair: null };
const mockApi = jest.fn(async (_path: string, _guard: unknown, options?: { method?: string; body?: Record<string, unknown> }) => {
  if (options?.method === 'PUT') mockAccount = { ...mockAccount, ...options.body };
  return mockAccount;
});
jest.mock('../AppState', () => ({ useApp: () => ({ session: mockSession, api: mockApi, ready: true }) }));
let state: ReturnType<typeof useMe>;
function Probe() { const value = useMe(); useEffect(() => { state = value; }, [value]); return null; }
beforeEach(() => { jest.clearAllMocks(); jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null); mockSession = null; mockAccount = { items: [], me: null, pair: null }; });
it('persists date and sex and restores them after a fresh mount', async () => {
  const first = await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(state.ready).toBe(true));
  const value = { birth: '1987-06-14', sex: 'm' as const };
  await act(() => state.saveMe(value));
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith('arcana.me', JSON.stringify(value));
  await first.unmount();
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(JSON.stringify(value));
  await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(state.me).toEqual(value));
});
it('does not replace my date when writing fails and ignores corrupt stored dates', async () => {
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce('{"birth":"2000-02-31","sex":"f"}');
  await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(state.ready).toBe(true));
  expect(state.me).toBeNull();
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('No storage'));
  await act(async () => {
    await expect(state.saveMe({ birth: '1987-06-14', sex: 'f' })).rejects.toThrow('No storage');
  });
  expect(state.me).toBeNull();
});

const puts = () => mockApi.mock.calls.filter(([, , options]) => options?.method === 'PUT').map(([, , options]) => options!.body);

it('keeps a guest\'s choice on the device, writes nothing on sign-in and sends a choice made by hand', async () => {
  const view = await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(state.ready).toBe(true));
  await act(() => state.saveMe({ birth: '1987-06-14', sex: 'f' }));
  expect(puts()).toEqual([]);
  mockSession = { user: { id: 1 } };
  await view.rerender(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/people', expect.any(Function)));
  expect(puts()).toEqual([]);
  expect(state.me).toEqual({ birth: '1987-06-14', sex: 'f' });
  await act(() => state.savePair({ a: '1987-06-14', b: '1994-12-27', name: 'Вика' }));
  await waitFor(() => expect(mockAccount.pair).toEqual({ a: '1987-06-14', b: '1994-12-27', a_name: '', b_name: 'Вика' }));
});

it('takes the account\'s choice when the app starts signed in: it may have changed on the site', async () => {
  mockSession = { user: { id: 1 } };
  mockAccount = { items: [], me: { birth: '1993-03-31', sex: 'm' }, pair: { a: '1993-03-31', b: '1994-12-27', a_name: '', b_name: 'Вика' } };
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(JSON.stringify({ birth: '2000-01-01', sex: 'f' }));
  await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(state.me).toEqual({ birth: '1993-03-31', sex: 'm' }));
  await waitFor(() => expect(state.pair).toEqual({ a: '1993-03-31', b: '1994-12-27', first: undefined, name: 'Вика' }));
  expect(puts()).toEqual([]);
});

const me = { birth: '1987-06-14', sex: 'f' as const };
const stored = (values: Record<string, string>) => jest.mocked(SecureStore.getItemAsync).mockImplementation(async key => values[key] ?? null);

it('«Выйти» forgets the date on the device and who chose it, and leaves the account alone', async () => {
  stored({ 'arcana.me': JSON.stringify(me), 'arcana.me-owner': '1' });
  mockSession = { user: { id: 1 } };
  await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(state.me).toEqual(me));
  mockSession = null;
  await act(() => state.forgetOnSignOut());
  expect(state.me).toBeNull();
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('arcana.me');
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('arcana.me-owner');
  expect(puts()).toEqual([]);
});

it('another person signing in does not get the date the previous one chose here', async () => {
  stored({ 'arcana.me': JSON.stringify(me), 'arcana.me-owner': '1' });
  mockSession = { user: { id: 2 } };
  await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(SecureStore.setItemAsync).toHaveBeenCalledWith('arcana.me-owner', '2'));
  await waitFor(() => expect(state.me).toBeNull());
  expect(puts()).toEqual([]);
});

it('another person with a date in the account gets their own date', async () => {
  stored({ 'arcana.me': JSON.stringify(me), 'arcana.me-owner': '1' });
  mockAccount = { items: [], me: { birth: '1990-05-05', sex: 'm' }, pair: null };
  mockSession = { user: { id: 2 } };
  await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(state.me).toEqual({ birth: '1990-05-05', sex: 'm' }));
});

it.each([['the same person again', '1'], ['a guest signing in for the first time', null]])('%s keeps the date chosen here', async (_name, owner) => {
  stored({ 'arcana.me': JSON.stringify(me), ...(owner ? { 'arcana.me-owner': owner } : {}) });
  mockSession = { user: { id: 1 } };
  await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(SecureStore.setItemAsync).toHaveBeenCalledWith('arcana.me-owner', '1'));
  expect(state.me).toEqual(me);
});
