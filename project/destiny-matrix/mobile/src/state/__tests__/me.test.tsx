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
beforeEach(() => { jest.clearAllMocks(); mockSession = null; mockAccount = { items: [], me: null, pair: null }; });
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
