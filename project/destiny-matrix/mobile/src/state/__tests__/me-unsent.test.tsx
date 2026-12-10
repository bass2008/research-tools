import { expect, it, jest } from '@jest/globals';
import { act, render, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useEffect } from 'react';
import { MeProvider, useMe } from '../Me';
import { ApiError } from '../../native/http';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockStore.set(key, value); },
  deleteItemAsync: async (key: string) => { mockStore.delete(key); },
}));
const old = { birth: '1980-01-01', sex: 'f' };
let mockDown = true;
const mockPuts: unknown[] = [];
const mockApi = jest.fn(async (_p: string, _g: unknown, options?: { method?: string; body?: unknown }) => {
  if (options?.method === 'PUT') {
    if (mockDown) throw new ApiError(0, 'Нет связи с сервером. Проверьте интернет и повторите.');
    mockPuts.push(options.body);
    return { items: [], me: null, pair: null };
  }
  return { items: [], me: old, pair: null };
});
jest.mock('../AppState', () => ({ useApp: () => ({ session: { user: { id: 1 } }, api: mockApi, ready: true }) }));
const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
let state: ReturnType<typeof useMe>;
function Probe() { const value = useMe(); useEffect(() => { state = value; }, [value]); return null; }

it('a date that did not reach the account is sent again instead of being replaced by the account’s older one', async () => {
  let onChange: ((s: string) => void) | undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, f: (s: string) => void) => { onChange = f; return { remove: jest.fn() }; }) as never);
  await render(<MeProvider><Probe /></MeProvider>);
  await waitFor(() => expect(state.me).toEqual(old));
  const chosen = { birth: '1991-05-20', sex: 'f' as const };
  await act(() => state.saveMe(chosen));
  await act(async () => { await new Promise(r => setTimeout(r, 10)); });
  // a lost connection is reported by the request layer (native/http.ts), not a second time here
  expect(mockReport).not.toHaveBeenCalled();
  // still offline: the return keeps the person's own date
  await act(async () => { onChange?.('active'); await new Promise(r => setTimeout(r, 10)); });
  expect(state.me).toEqual(chosen);
  // back online: the unsent date goes first
  mockDown = false;
  await act(async () => { onChange?.('active'); await new Promise(r => setTimeout(r, 10)); });
  expect(JSON.stringify(mockPuts[0])).toContain('1991-05-20');
});
