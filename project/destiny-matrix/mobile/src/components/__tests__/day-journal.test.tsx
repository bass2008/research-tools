import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { AppState } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { MyDay } from '../MyDay';
import { MyDays } from '../MyDays';
import { dayJournal } from '../../native/dayJournal';

const mockNavigate = jest.fn();
const mockFiles = new Map<string, string>();
let mockLocale: 'ru' | 'en' = 'ru';
let mockFocused = true;
let mockDate = '2026-11-10';
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockNavigate(...args), navigate: jest.fn() },
  useFocusEffect: (effect: () => (() => void) | undefined) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => mockFocused ? effect() : undefined, [effect, mockFocused]),
}));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: mockLocale, api: async () => null,
  t: (ru: string, en: string) => mockLocale === 'ru' ? ru : en, session: null,
}) }));
jest.mock('../../daily/DailyProvider', () => ({ useDailySelection: () => ({ dateKey: mockDate }) }));
jest.mock('../AppLink', () => ({ useNavigate: () => async (href: string) => { mockNavigate(href); } }));
jest.mock('../../native/cache', () => ({
  readDeviceData: jest.fn(async (key: string) => {
    const raw = mockFiles.get(key);
    return raw ? JSON.parse(raw) : null;
  }),
  writeDeviceData: jest.fn(async (key: string, value: unknown) => { mockFiles.set(key, JSON.stringify(value)); }),
}));

let birth: string;
let sequence = 0;
const originalState = AppState.currentState;
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
  AppState.currentState = 'active';
  mockLocale = 'ru'; mockFocused = true; mockDate = '2026-11-10';
  birth = `1987-06-${String(++sequence).padStart(2, '0')}`;
});
afterEach(() => { jest.useRealTimers(); AppState.currentState = originalState; });
const today = () => <MyDay birth={birth} dateKey={mockDate} points={{}} />;

it('does not record a mounted Today tab until it is focused', async () => {
  mockFocused = false;
  const view = await render(today());
  expect(dayJournal(birth).getSnapshot().days).toEqual([]);
  mockFocused = true;
  await view.rerender(today());
  expect(dayJournal(birth).getSnapshot().days).toHaveLength(1);
});

it('shows the empty history for a first visit, then past days and their article links', async () => {
  await dayJournal(birth).visit(mockDate, 8);
  const view = await render(<MyDays birth={birth} />);
  expect(screen.getByTestId('my-days-empty')).toHaveTextContent(/Здесь останутся дни/);
  await act(async () => {
    await dayJournal(birth).saveNote('2026-11-09', 6, 'Тёплая встреча');
    await dayJournal(birth).visit('2026-11-08', 4);
  });
  expect(screen.queryByTestId(`my-days-${mockDate}`)).toBeNull();
  expect(screen.getByText('Тёплая встреча').props.numberOfLines).toBe(2);
  await fireEvent.press(screen.getByTestId('my-days-2026-11-09'));
  expect(mockNavigate).toHaveBeenCalledWith('/encyclopedia/arcanum/6');
  await view.rerender(<MyDays birth="2000-02-02" />);
  expect(screen.queryByText('Тёплая встреча')).toBeNull();
  expect(screen.getByTestId('my-days-empty')).toBeTruthy();
});

it('has no diary on Today: no note, no streak, no link to My days', async () => {
  await render(today());
  expect(screen.queryByTestId('day-note-input')).toBeNull();
  expect(screen.queryByTestId('my-day-streak')).toBeNull();
  expect(screen.queryByTestId('my-days-link')).toBeNull();
});
