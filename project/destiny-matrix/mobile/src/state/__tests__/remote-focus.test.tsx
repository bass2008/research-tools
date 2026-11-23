import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { act, render, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { useRemote } from '../useRemote';

const mockApi = jest.fn(async () => ({ text: 'Loaded' }));
const mockApp = { base: 'https://example.org', locale: 'ru', session: { user: { id: 1 } }, ready: true, version: 0, api: mockApi, t: (ru: string) => ru };
let mockFocus: (() => (() => void) | void) | null = null;
const cleanups: (() => void)[] = [];
const focus = () => { const cleanup = mockFocus?.(); if (cleanup) cleanups.push(cleanup); };
jest.mock('../AppState', () => ({ useApp: () => mockApp }));
jest.mock('expo-router', () => ({ useFocusEffect: (callback: () => (() => void) | void) => { mockFocus = callback; } }));
jest.mock('../../native/cache', () => ({ cacheGeneration: () => 0, dropCache: jest.fn(), readCache: async () => null, writeCache: async () => {} }));
const guard = (value: unknown): value is { text: string } => !!value && typeof (value as { text: string }).text === 'string';
let remote: ReturnType<typeof useRemote<{ text: string }>>;
function Probe({ keep = false }: { keep?: boolean }) {
  const value = useRemote('/readings', guard, { private: true });
  useEffect(() => { if (keep) remote = value; }, [keep, value]); return null;
}
beforeEach(() => { mockApi.mockClear(); });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); jest.restoreAllMocks(); });

it('asks once for a list several parts of a tab ask for, and not again when the tab is shown with fresh data', async () => {
  await render(<><Probe keep /><Probe /><Probe /></>);
  await waitFor(() => expect(remote.data?.text).toBe('Loaded'));
  expect(mockApi).toHaveBeenCalledTimes(1);
  await act(async () => focus());
  expect(mockApi).toHaveBeenCalledTimes(1);
  // after an action the screen reloads: that always reaches the server
  await act(async () => remote.reload());
  await waitFor(() => expect(mockApi).toHaveBeenCalledTimes(2));
});

it('refreshes a shown tab whose data is older than half a minute', async () => {
  const now = Date.now();
  await render(<Probe keep />);
  await waitFor(() => expect(remote.data?.text).toBe('Loaded'));
  const calls = mockApi.mock.calls.length;
  jest.spyOn(Date, 'now').mockReturnValue(now + 31000);
  await act(async () => focus());
  await waitFor(() => expect(mockApi.mock.calls.length).toBe(calls + 1));
});

it('does not call other screens\' data old when only rechecking (the bell on each tab press)', async () => {
  await render(<Probe keep />);
  await waitFor(() => expect(remote.data?.text).toBe('Loaded'));
  await act(async () => remote.recheck());
  await waitFor(() => expect(mockApi).toHaveBeenCalledTimes(2));
  await act(async () => focus());
  expect(mockApi).toHaveBeenCalledTimes(2);
});
