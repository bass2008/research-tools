import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { computePair } from '@/lib/pair/engine';
import titles from '../../daily/pair-titles.json';
import { PairToday } from '../today/PairToday';
import { CloseToday } from '../today/CloseToday';
import { dayNumber as dayArcanum } from '@/lib/today/model';
import { nextBirthday } from '@/lib/today/close';
import { people } from '../../native/people';

const mockNavigate = jest.fn();
const mockFiles = new Map<string, string>();
const mockPaths: string[] = [];
const me = '1993-03-31', partner = '1996-02-05';
const pair = computePair(me, partner, 'ru');
const meetKey = `meet:${pair.p.A}+${pair.p.B}`;
const mockPreview = { units: { [meetKey]: { unit: meetKey, title: 'Открытый заголовок', meaning: 'Смысл встречи', text: ['Открытый текст сферы'] } } };
jest.mock('expo-router', () => ({ router: { navigate: (...args: unknown[]) => mockNavigate(...args), push: (...args: unknown[]) => mockNavigate(...args), dismissTo: (...args: unknown[]) => mockNavigate(...args) } }));
jest.mock('../DailyTheme', () => ({ DailyTheme: () => null }));
let mockSession: { user: { id: number } } | null = null;
const mockReadings = { items: [
  { id: 7, product: 'pair', title: 'Мы с Олегом', access: 'locked', inputs: { a: { birth: '1990-07-20', name: 'Олег' }, b: { birth: me } } },
  { id: 9, product: 'pair', title: 'Мы с Викой', access: 'forever', inputs: { a: { birth: me }, b: { birth: '1994-12-28', name: 'Вика' } } },
  { id: 8, product: 'pair', title: 'Скрытая', access: 'locked', today_hidden: true, inputs: { a: { birth: me }, b: { birth: '1985-05-05', name: 'Ира' } } },
] };
const mockApi = async () => null;
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', session: mockSession, base: 'https://arcana-sense.com', t: (ru: string) => ru, api: mockApi }) }));
const mockTerms: Record<string, unknown> = { prices: { first: 1990 }, max_days: 3 };
jest.mock('../../state/useRemote', () => ({
  useRemote: (path: string | null) => {
    if (path) mockPaths.push(path);
    const data = path?.startsWith('/pair/preview') ? mockPreview : path === '/readings' ? mockReadings : path === '/individual-orders/terms' ? mockTerms : undefined;
    return { data, loading: false, offline: false, reload: () => {} };
  },
}));
let mockCanPurchase = false;
jest.mock('../../state/Billing', () => ({ useBilling: () => ({ canPurchase: mockCanPurchase, canBuy: mockCanPurchase, price: () => null }) }));
const mockOpen = jest.fn();
jest.mock('../AppLink', () => ({ useNavigate: () => (href: string) => mockOpen(href) }));
jest.mock('../../native/cache', () => ({
  readDeviceData: jest.fn(async (key: string) => { const raw = mockFiles.get(key); return raw ? JSON.parse(raw) : null; }),
  writeDeviceData: jest.fn(async (key: string, value: unknown) => { mockFiles.set(key, JSON.stringify(value)); }),
}));

beforeEach(() => { mockNavigate.mockClear(); });

it('starts empty, adds someone close on this device only and builds the couple dial', async () => {
  await render(<PairToday me={me} dateKey="2026-11-12" />);
  await act(async () => {});
  expect(screen.getByTestId('pair-today-empty')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('pair-add-open'));
  await fireEvent.changeText(screen.getByTestId('pair-add-name'), 'Аня');
  await fireEvent.changeText(screen.getByTestId('pair-add-day'), '5');
  await fireEvent.changeText(screen.getByTestId('pair-add-month'), '2');
  await fireEvent.changeText(screen.getByTestId('pair-add-year'), '1996');
  await fireEvent.press(screen.getByTestId('pair-add-save'));
  await act(async () => {});
  expect(JSON.parse(mockFiles.get('arcana.people.v1')!).people).toEqual([expect.objectContaining({ name: 'Аня', birth: partner })]);
  expect(screen.getByTestId('pair-today-title')).toHaveTextContent('Я и Аня');
  expect(screen.getByTestId('pair-dial')).toBeTruthy();
  // two people: the pair is obvious, nobody is marked, the cross stays
  expect(screen.getByTestId('pair-person-me').props.accessibilityState.selected).toBe(false);
  expect(screen.getByLabelText(/^Аня: /).props.accessibilityState.selected).toBe(false);
  expect(screen.getByTestId('pair-person-remove')).toBeTruthy();
  expect(mockPaths.some(path => path.startsWith('/pair/preview?') && !path.includes(partner) && !path.includes(me))).toBe(true);
});

it('shows a free sphere in full and only the title of a locked one', async () => {
  await render(<PairToday me={me} dateKey="2026-11-12" />);
  await act(async () => {});
  expect(screen.getByTestId('pair-sphere-title')).toHaveTextContent('Ради чего встретились');
  expect(screen.getByTestId('pair-sphere-free')).toBeTruthy();
  expect(screen.getByText('Открытый текст сферы')).toBeTruthy();
  expect(screen.getAllByText(new RegExp(`я ${pair.a.A} \\+ Аня ${pair.b.A} = `)).length).toBeGreaterThan(0);
  for (let i = 0; i < 6; i++) await fireEvent.press(screen.getByTestId('pair-sphere-next'));
  expect(screen.getByTestId('pair-sphere-title')).toHaveTextContent('Деньги пары');
  expect(screen.getByTestId('pair-sphere-locked')).toBeTruthy();
  const moneyKey = `money:${pair.p.L}-${pair.p.R2}-${pair.p.R}`;
  expect(screen.getByText(`«${(titles.ru as Record<string, string>)[moneyKey]}»`)).toBeTruthy();
  expect(screen.getByText('в полном разборе пары')).toBeTruthy();
  expect(screen.queryByText('Открытый текст сферы')).toBeNull();
  await fireEvent.press(screen.getByTestId('pair-sphere-prev'));
  await fireEvent.press(screen.getByTestId('pair-open-reading'));
  expect(mockNavigate).toHaveBeenCalledWith({ pathname: '/compatibility', params: { a: me, b: partner } });
});

it('rejects an impossible date and keeps nothing on the device', async () => {
  mockFiles.clear();
  await render(<PairToday me={me} dateKey="2026-11-12" />);
  await act(async () => {});
  await fireEvent.press(screen.getAllByTestId('pair-add-open')[0]);
  await fireEvent.changeText(screen.getByTestId('pair-add-day'), '31');
  await fireEvent.changeText(screen.getByTestId('pair-add-month'), '2');
  await fireEvent.changeText(screen.getByTestId('pair-add-year'), '1996');
  await fireEvent.press(screen.getByTestId('pair-add-save'));
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(mockFiles.size).toBe(0);
});

it('offers a couple saved in the account next to the people on this device', async () => {
  mockSession = { user: { id: 1 } };
  await render(<PairToday me={me} dateKey="2026-11-12" />);
  await act(async () => {});
  await fireEvent.press(screen.getByTestId('pair-person-r7'));
  expect(screen.getByTestId('pair-today-title')).toHaveTextContent('Я и Олег');
  expect(screen.getByTestId('pair-person-me').props.accessibilityState.selected).toBe(true);
  expect(screen.getByTestId('pair-person-r7').props.accessibilityState.selected).toBe(true);
  expect(screen.getByTestId('pair-person-r9').props.accessibilityState.selected).toBe(false);
  expect(screen.queryByTestId('pair-person-remove')).toBeNull();
  expect(screen.getByTestId('pair-person-hide')).toBeTruthy();
  expect(screen.queryByTestId('pair-person-r8')).toBeNull();
  expect(screen.getByTestId('pair-person-me')).toHaveTextContent(/^Я\d+Я/);
  expect(screen.getByTestId('pair-full-free')).toBeTruthy();
  mockSession = null;
});

it('builds the couple dial for two close people without me and brings me back with a tap', async () => {
  mockSession = { user: { id: 1 } };
  await render(<PairToday me={me} dateKey="2026-11-12" />);
  await act(async () => {});
  await fireEvent.press(screen.getByTestId('pair-person-r7'));
  await fireEvent.press(screen.getByTestId('pair-person-r9'));
  expect(screen.getByTestId('pair-today-title')).toHaveTextContent('Олег и Вика');
  expect(screen.getByText(/^Сегодня: Олег — \d+ · .+, Вика — \d+ · /)).toBeTruthy();
  expect(screen.getByTestId('pair-person-me').props.accessibilityState.selected).toBe(false);
  expect(screen.getByTestId('pair-person-r7').props.accessibilityState.selected).toBe(true);
  expect(screen.getByTestId('pair-person-r9').props.accessibilityState.selected).toBe(true);
  expect(screen.getAllByTestId('pair-person-hide')).toHaveLength(2);
  expect(screen.getByText('Совместимость · Олег и Вика')).toBeTruthy();
  // Вика's couple with me is bought, this one is not: the calculator opens with both dates
  await fireEvent.press(screen.getByTestId('pair-full-free'));
  expect(mockNavigate).toHaveBeenLastCalledWith({ pathname: '/compatibility', params: { a: '1990-07-20', b: '1994-12-28' } });
  await fireEvent.press(screen.getByTestId('pair-person-me'));
  expect(screen.getByTestId('pair-today-title')).toHaveTextContent('Я и Вика');
  expect(screen.getByTestId('pair-full-open')).toBeTruthy();
  mockSession = null;
});

it('opens a bought couple without a lock and leads to its own reading', async () => {
  mockSession = { user: { id: 1 } };
  mockCanPurchase = true;
  await render(<PairToday me={me} dateKey="2026-11-12" />);
  await act(async () => {});
  await fireEvent.press(screen.getByTestId('pair-person-r9'));
  await fireEvent.press(screen.getByTestId('pair-sphere-next'));
  await fireEvent.press(screen.getByTestId('pair-sphere-next'));
  expect(screen.getByTestId('pair-sphere-locked')).toBeTruthy();
  expect(screen.queryByTestId('pair-sphere-subscribe')).toBeNull();
  expect(screen.queryByTestId('pair-full-free')).toBeNull();
  await fireEvent.press(screen.getByTestId('pair-full-open'));
  expect(mockNavigate).toHaveBeenLastCalledWith('/reading/9');
  await fireEvent.press(screen.getByTestId('pair-person-r7'));
  expect(screen.getByTestId('pair-full-free')).toBeTruthy();
  expect(screen.getByTestId('pair-subscription')).toBeTruthy();
  expect(screen.getByTestId('close-day-title')).toBeTruthy();
  mockSession = null;
  mockCanPurchase = false;
});

it('counts the next birthday, moving 29 February to the 28th in a common year', () => {
  const today = new Date(2026, 10, 12, 12);
  expect(nextBirthday('1963-11-23', today)).toMatchObject({ days: 11, age: 63 });
  expect(nextBirthday('1990-11-12', today)).toMatchObject({ days: 0, age: 36 });
  expect(nextBirthday('1990-11-11', today)?.date.getFullYear()).toBe(2027);
  expect(nextBirthday('1992-02-29', today)?.date.getDate()).toBe(28);
});

describe('everyone together', () => {
  const ids: Record<string, string> = {};
  beforeAll(async () => {
    let clock = 1_800_000_000_000;
    const now = jest.spyOn(Date, 'now').mockImplementation(() => clock++);
    for (const [name, birth] of [['Мама', '1963-11-23'], ['Миша', '2015-07-23'], ['Папа', '1959-01-19']]) ids[name] = (await people.add(name, birth, 'ru')).id;
    now.mockRestore();
  });

  it('puts me and the close ones into one week and marks shared energies', async () => {
    await render(<PairToday me={me} dateKey="2026-11-12" />);
    await act(async () => {});
    expect(screen.getByTestId('pair-week')).toHaveTextContent(/Ближайшие 7 дней/);
    expect(screen.getByText('✧ Вы и Миша — одна энергия все 7 дней')).toBeTruthy();
    expect(screen.getByTestId(`pair-week-${ids['Папа']}-0`)).toHaveTextContent(/✧/);
    expect(screen.getByTestId(`pair-week-${ids['Папа']}-1`)).not.toHaveTextContent(/✧/);
    expect(screen.getByTestId('pair-week-me-0')).not.toHaveTextContent(/✧/);
    const shared = screen.getAllByTestId('pair-shared-today').map(node => String(node.props.children));
    expect(shared).toEqual([expect.stringMatching(/^✧ Сегодня одна энергия: вы и Миша — \d+ · [^;]+; Мама и Папа — \d+ · /)]);
    expect(screen.getByTestId('pair-week-detail')).toHaveTextContent(/^ЯВы · личный деньЧетверг, 12 ноября · \d+ ·/);
    await fireEvent.press(screen.getByTestId(`pair-week-${ids['Мама']}-2`));
    expect(screen.getByTestId('pair-week-detail')).toHaveTextContent(/^ММама · личный деньСуббота, 14 ноября · \d+ ·/);
    await fireEvent.press(screen.getByTestId('pair-week-next'));
    expect(screen.getByTestId('pair-week')).toHaveTextContent(/Следующие 7 дней/);
    expect(screen.queryByTestId('pair-week-detail')).toBeNull();
  });

  it('lists birthdays and offers the individual gift only where purchases are allowed', async () => {
    await render(<PairToday me={me} dateKey="2026-11-12" />);
    await act(async () => {});
    expect(screen.getByTestId(`birthday-${ids['Мама']}`)).toHaveTextContent(/23 ноября · исполнится 63.*11.*дней/);
    expect(screen.queryByTestId('birthday-gift')).toBeNull();
    expect(screen.queryByText(/₽/)).toBeNull();
    mockCanPurchase = true;
    await render(<PairToday me={me} dateKey="2026-11-12" />);
    await act(async () => {});
    expect(screen.getByTestId('birthday-gift')).toHaveTextContent(/Подарок к 23 ноября.*3 рабочих дня.*до 18 ноября включительно.*1\s990\s₽/);
    await fireEvent.press(screen.getByTestId('birthday-gift-open'));
    expect(mockOpen).toHaveBeenCalledWith('https://arcana-sense.com/ru/individual');
    mockCanPurchase = false;
  });

  it('prices the gift from the server table, not by a rule of its own', async () => {
    mockCanPurchase = true;
    mockTerms.table = { after_three: true, rows: [{ n: 1, mine: 1190 }], discount: { personal: 0, pair: 0 } };
    await render(<PairToday me={me} dateKey="2026-11-12" />);
    await act(async () => {});
    expect(screen.getByTestId('birthday-gift')).toHaveTextContent(/1\s190\s₽/);
    delete mockTerms.table;
    mockCanPurchase = false;
  });

  it('names someone added without a name as the site does', async () => {
    const { id } = await people.add('', '1988-11-28', 'ru');
    await render(<PairToday me={me} dateKey="2026-11-12" />);
    await act(async () => {});
    await fireEvent.press(screen.getByTestId(`pair-person-${id}`));
    expect(screen.getByTestId(`pair-person-${id}`)).toHaveTextContent(/^Б\d+Близкий \d/);
    expect(screen.getByTestId('pair-today-title')).toHaveTextContent(/^Я и Близкий \d$/);
    expect(screen.getAllByText(/^я \d+ \+ Близкий \d · \d+ = /).length).toBeGreaterThan(0);
    expect(screen.getByTestId(`birthday-${id}`)).toHaveTextContent(/^ББлизкий \d28 ноября · исполнится 38/);
    await people.remove(id, 'ru');
  });
});

it('shows the day number of every visible saved person on the personal tab', async () => {
  mockSession = { user: { id: 1 } };
  const date = new Date(2026, 10, 12, 12), onPair = jest.fn();
  await render(<CloseToday me={me} date={date} onPair={onPair} />);
  await act(async () => {});
  expect(screen.getByTestId('close-today-r7')).toHaveTextContent(`Олег · ${dayArcanum({ y: 1990, m: 7, d: 20 }, date)}`);
  expect(screen.queryByTestId('close-today-r8')).toBeNull();
  await fireEvent.press(screen.getByTestId('close-today-pair'));
  expect(onPair).toHaveBeenCalled();
  mockSession = null;
});
