import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { VersionGate } from '../VersionGate';

const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
const mockStore: Record<string, string> = {};
jest.mock('../AppState', () => ({ useApp: () => ({ api: mockApi, t: (ru: string) => ru }) }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.2.0', extra: { store: 'rustore' } } } }));
jest.mock('expo-secure-store', () => ({ getItem: (k: string) => mockStore[k] ?? null, setItem: (k: string, v: string) => { mockStore[k] = v; } }));
jest.mock('../../native/updates', () => ({ ...jest.requireActual<object>('../../native/updates'), nativeVersion: () => '1.2.0' }));

beforeEach(() => { jest.clearAllMocks(); for (const k of Object.keys(mockStore)) delete mockStore[k]; });

const answer = (min: string, latest: string) => mockApi.mockResolvedValue({ min, latest, url: 'https://www.rustore.ru/catalog/app/com.arcanasense.app' });

it('stops an outdated version at «Обновите приложение» and asks its own store', async () => {
  answer('1.3.0', '1.4.0');
  await render(<VersionGate />);
  expect(await screen.findByTestId('update-required')).toBeTruthy();
  expect(mockApi).toHaveBeenCalledWith('/mobile/version?store=rustore', expect.any(Function), { anonymous: true });
  expect(screen.queryByTestId('update-banner')).toBeNull();
});

it('offers a newer version with a banner that stays closed for that version', async () => {
  answer('1.0.0', '1.3.0');
  const view = await render(<VersionGate />);
  await fireEvent.press(await screen.findByTestId('update-banner-close'));
  expect(screen.queryByTestId('update-banner')).toBeNull();
  await view.unmount();
  await render(<VersionGate />);
  await waitFor(() => expect(mockApi).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId('update-banner')).toBeNull();
});

it('says nothing to an up-to-date version', async () => {
  answer('1.0.0', '1.2.0');
  await render(<VersionGate />);
  await waitFor(() => expect(mockApi).toHaveBeenCalled());
  expect(screen.queryByTestId('update-banner')).toBeNull();
  expect(screen.queryByTestId('update-required')).toBeNull();
});
