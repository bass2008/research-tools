import { beforeEach, expect, it, jest } from '@jest/globals';
import { Text } from 'react-native';
import { render, screen, waitFor, fireEvent } from '@testing-library/react-native';
import { AppProvider, useApp } from '../../state/AppState';
import { Action } from '../../components/ui';
import { isRecord } from '../../native/http';

const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
jest.mock('../../native/cache', () => ({ clearPrivateCache: () => {}, revokePrivateAccess: () => {} }));
const mockStore: Record<string, string> = { 'arcana.session': JSON.stringify({ token: 'jwt-30-days-old', user: { id: 5, email: 'a@b.c' } }), 'arcana.base': 'https://arcana-sense.com' };
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore[k] ?? null), setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async (k: string) => { delete mockStore[k]; }), getItem: jest.fn(() => null), setItem: jest.fn(),
}));

function Probe() {
  const { session, ready, api, expired } = useApp();
  return <>
    <Text testID="state">{ready ? (session ? 'signed-in' : expired ? 'guest-expired' : 'guest') : 'loading'}</Text>
    <Action testID="open" title="Мои разборы" onPress={async () => { await api('/readings', isRecord); }} />
  </>;
}
beforeEach(() => { jest.clearAllMocks(); globalThis.fetch = jest.fn(async () => new Response('{"detail":"Сессия истекла"}', { status: 401 })) as typeof fetch; });

it('the token has expired: the person is signed out and the sign-in screen is told why', async () => {
  await render(<AppProvider><Probe /></AppProvider>);
  await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('signed-in'));
  await fireEvent.press(screen.getByTestId('open'));
  await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('guest-expired'));
  expect(mockStore['arcana.session']).toBeUndefined();

});
