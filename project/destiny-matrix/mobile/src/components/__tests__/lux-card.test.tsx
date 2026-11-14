import { beforeEach, expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { TarotCard } from '../lux/TarotCard';

let mockReduced = false;
jest.mock('../lux/motion', () => ({
  useMotion: () => ({ reduced: mockReduced, ready: true, focused: true, running: false }),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn<() => Promise<string | null>>().mockResolvedValue(null),
  setItemAsync: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru }) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));

beforeEach(() => { jest.clearAllMocks(); mockReduced = false; });

it('remembers a daily reveal across remounts and permits the next day', async () => {
  const first = await render(<TarotCard n={6} dayKey="2026-11-10" />);
  await waitFor(() => expect(SecureStore.setItemAsync).toHaveBeenCalledWith('arcana.card-revealed', '2026-11-10'));
  await first.unmount();
  const second = await render(<TarotCard n={6} dayKey="2026-11-10" />);
  expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
  await second.rerender(<TarotCard n={17} dayKey="2026-11-11" />);
  await waitFor(() => expect(SecureStore.setItemAsync).toHaveBeenCalledWith('arcana.card-revealed', '2026-11-11'));
});

it('honours a previously stored reveal after a cold launch', async () => {
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce('2026-11-12');
  await render(<TarotCard n={9} dayKey="2026-11-12" />);
  await waitFor(() => expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1));
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});

it('counts a static reduced-motion appearance as today’s reveal', async () => {
  mockReduced = true;
  const view = await render(<TarotCard n={9} dayKey="2026-11-13" />);
  await waitFor(() => expect(SecureStore.setItemAsync).toHaveBeenCalledWith('arcana.card-revealed', '2026-11-13'));
  mockReduced = false;
  await view.rerender(<TarotCard n={9} dayKey="2026-11-13" />);
  expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
});
