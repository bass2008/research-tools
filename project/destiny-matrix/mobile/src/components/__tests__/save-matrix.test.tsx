import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { View } from 'react-native';
import { SaveMatrix } from '../SaveMatrix';

let mockSession: object | null = { user: { id: 1 } };
let mockItems: object[] = [];
const mockApi = jest.fn(async () => ({ id: 7 }));
const mockReload = jest.fn();
const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a) } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ session: mockSession, api: mockApi, setLocale: jest.fn(), t: (ru: string) => ru }) }));
jest.mock('../../state/Design', () => ({ usePalette: () => ({ accent: '#087b75' }) }));
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({ getItem: (key: string) => mockStore.get(key) ?? null,
  setItem: (key: string, value: string) => { mockStore.set(key, value); } }));
jest.mock('../../state/useRemote', () => ({ useRemote: () => ({ data: { items: mockItems }, loading: false, reload: mockReload }) }));

const row = (extra: object) => ({ id: 3, product: 'personal', inputs: { birth: '1987-06-14', sex: 'f' }, unlocked: false, ...extra });

beforeEach(() => { mockSession = { user: { id: 1 } }; mockItems = []; mockStore.clear(); jest.clearAllMocks(); });

it('saves once and offers no second save for an unpaid saved matrix', async () => {
  const view = await render(<SaveMatrix birth="1987-06-14" sex="f" />);
  await fireEvent.press(screen.getByTestId('save-reading'));
  expect(mockApi).toHaveBeenCalledTimes(1);
  mockItems = [row({})];
  await view.rerender(<SaveMatrix birth="1987-06-14" sex="f" />);
  expect(screen.queryByTestId('save-reading')).toBeNull();
  // already in the account: nothing is shown
  expect(screen.queryByText('Сохранено в кабинете')).toBeNull();
  expect(view.toJSON()).toBeNull();
});

it('still offers saving when only another date or a pair is saved', async () => {
  mockItems = [row({ inputs: { birth: '1990-01-01', sex: 'f' } }), row({ product: 'pair' })];
  await render(<SaveMatrix birth="1987-06-14" sex="f" />);
  expect(screen.getByTestId('save-reading')).toBeTruthy();
});

it('gives a guest one sign-in button with the reason', async () => {
  mockSession = null;
  await render(<SaveMatrix birth="1987-06-14" sex="f" />);
  expect(screen.getByText('Матрица сохранится и будет на всех ваших устройствах.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('save-reading-auth'));
  await screen.findByTestId('save-reading-auth');
  expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/login'));
});

it('«Скрыть» puts the offer away for this date, also after a restart, until another date is open', async () => {
  const view = await render(<View><SaveMatrix birth="1987-06-14" sex="f" /></View>);
  await fireEvent.press(view.getByTestId('save-reading-hide'));
  await waitFor(() => expect(view.queryByTestId('save-reading')).toBeNull());
  expect(mockApi).not.toHaveBeenCalled();
  await view.rerender(<View><SaveMatrix birth="1990-01-01" sex="f" /></View>);
  expect(view.getByTestId('save-reading')).toBeTruthy();
  // a new card, as after a restart, reads the hidden date from the phone
  await view.rerender(<View><SaveMatrix key="restart" birth="1987-06-14" sex="f" /></View>);
  expect(view.queryByTestId('save-reading')).toBeNull();
});

it('a guest can put the sign-in offer away too', async () => {
  mockSession = null;
  const view = await render(<View><SaveMatrix birth="1987-06-14" sex="f" /></View>);
  await fireEvent.press(view.getByTestId('save-reading-hide'));
  await waitFor(() => expect(view.queryByTestId('save-reading-auth')).toBeNull());
});
