import { beforeEach, expect, it, jest } from '@jest/globals';
import { Text } from 'react-native';
import { render, screen, waitFor, act } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { AppProvider, useApp } from '../../state/AppState';
import { Action } from '../../components/ui';
import { fireEvent } from '@testing-library/react-native';

const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => { throw new Error('Could not decrypt the value with the provided key'); }),
  setItemAsync: jest.fn(async () => { throw new Error('android.security.KeyStoreException: Key user not authenticated'); }),
  deleteItemAsync: jest.fn(async () => {}), getItem: jest.fn(() => null), setItem: jest.fn(),
}));

function Probe() {
  const { storageError, ready, authenticate } = useApp();
  return <>
    <Text testID="state">{ready ? `ready:${storageError}` : 'loading'}</Text>
    <Action testID="signin" title="Войти" onPress={() => authenticate({ token: 'tok', user: { id: 5, email: 'a@b.c' } } as never)} />
  </>;
}
beforeEach(() => { jest.clearAllMocks(); });

it('secure storage unreadable at launch: the error card is reported and offers a retry', async () => {
  await render(<AppProvider><Probe /></AppProvider>);
  await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('ready:Не удалось открыть защищённое хранилище / Secure storage unavailable'));
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaStorageFailed startup | storage']);
});

it('session cannot be written after a successful sign-in: a plain text, and Hawk hears it once', async () => {
  (SecureStore.getItemAsync as jest.Mock).mockImplementation(async () => null);
  await render(<AppProvider><Probe /></AppProvider>);
  await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('ready:'));
  await fireEvent.press(screen.getByTestId('signin'));
  expect(await screen.findByText('Не удалось сохранить вход на телефоне. Повторите или перезапустите приложение.')).toBeTruthy();
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`).filter(line => !line.includes('startup'))).toEqual(['ArcanaStorageFailed session | storage']);
});

function LangProbe() {
  const { storageError, ready, setLocale } = useApp();
  return <>
    <Text testID="lang-state">{ready ? `ready:${storageError}` : 'loading'}</Text>
    <Action testID="en" title="English" onPress={() => setLocale('en')} />
  </>;
}
it('the chosen language cannot be written: the app keeps working, Hawk hears it', async () => {
  (SecureStore.getItemAsync as jest.Mock).mockImplementation(async () => null);
  await render(<AppProvider><LangProbe /></AppProvider>);
  await waitFor(() => expect(screen.getByTestId('lang-state')).toHaveTextContent('ready:'));
  await fireEvent.press(screen.getByTestId('en'));
  await waitFor(() => expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toContain('ArcanaStorageFailed locale | storage'));
  expect(screen.getByTestId('lang-state')).not.toHaveTextContent('Language could not be saved');
});
