import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import { MyDay } from '../MyDay';
import { dayNumber as dayArcanum } from '@/lib/today/model';
import { capital } from '../today/parts';

const mockNavigate = jest.fn();
let mockLocale: 'ru' | 'en' = 'ru';
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: (...args: unknown[]) => mockNavigate(...args), dismissTo: (...args: unknown[]) => mockNavigate(...args) },
  useFocusEffect: jest.fn(),
}));
const mockApi = async () => mockCorpus;
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: mockLocale,
  t: (ru: string, en: string) => mockLocale === 'ru' ? ru : en, session: null, api: mockApi,
}) }));
jest.mock('../AppLink', () => ({ useNavigate: () => async (href: string) => { mockNavigate(href); } }));
let mockCorpus: unknown = undefined;

const birth = { y: 1987, m: 6, d: 14 };
const today = dayArcanum(birth, new Date(2026, 10, 10, 12));
const tomorrow = dayArcanum(birth, new Date(2026, 10, 11, 12));
const title = (n: number) => arcanaForLocale(mockLocale).arcanumTitle(n);

beforeEach(() => { jest.clearAllMocks(); mockLocale = 'ru'; });

it('shows the dial, my day card and switches days on the rail and the pager', async () => {
  await render(<MyDay birth="1987-06-14" points={{ E: today }} dateKey="2026-11-10" />);
  expect(screen.getByTestId('today-dial')).toBeTruthy();
  expect(screen.getByTestId('my-day-label')).toHaveTextContent(`Мой день · ${today} · ${title(today)}`);
  expect(screen.getByTestId('my-day-short')).toHaveTextContent(capital(arcanaForLocale('ru').arcanumShort(today)));
  expect(screen.getByTestId('my-day-together')).toHaveTextContent(/центром матрицы/);
  expect(screen.getByTestId('my-day-prev').props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByTestId('my-day-point'));
  expect(mockNavigate).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/matrix', params: expect.objectContaining({ point: 'E' }) }));
  await fireEvent.press(screen.getByTestId('my-day-1'));
  expect(screen.getByTestId('my-day-label')).toHaveTextContent(`Завтра · ${tomorrow} · ${title(tomorrow)}`);
  expect(screen.getByTestId('my-day-1').props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByTestId('my-day-next'));
  expect(screen.getByTestId('my-day-2').props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByTestId('my-day-prev'));
  await fireEvent.press(screen.getByTestId('my-day-prev'));
  expect(screen.getByTestId('my-day-label')).toHaveTextContent(/^Мой день · /);
});

it('links the matching point to its chapter and marks a locked chapter', async () => {
  const onChapter = jest.fn();
  await render(<MyDay birth="1987-06-14" points={{ E: today }} dateKey="2026-11-10" onChapter={onChapter} />);
  expect(screen.getByTestId('my-day-chapter')).toHaveTextContent('Раздел «Центр и внутренние точки» открыт\u00a0→');
  await fireEvent.press(screen.getByTestId('my-day-chapter'));
  expect(onChapter).toHaveBeenCalledWith('comfort');
});

it('marks the chapter of a paid section as locked', async () => {
  await render(<MyDay birth="1987-06-14" points={{ F: today }} dateKey="2026-11-10" />);
  expect(screen.getByTestId('my-day-chapter')).toHaveTextContent('Раздел «Родители и дети»\u00a0→');
  expect(screen.getAllByText('в полном разборе').length).toBeGreaterThan(0);
});

it('links the energy of the day to its article and says when it is not in my matrix', async () => {
  mockLocale = 'en';
  await render(<MyDay birth="1987-06-14" points={{}} dateKey="2026-11-10" />);
  expect(screen.getByTestId('my-day-label')).toHaveTextContent(`My day · ${today} · ${title(today)}`);
  expect(screen.queryByTestId('my-day-point')).toBeNull();
  expect(screen.getByTestId('my-day-none')).toHaveTextContent(/not in your matrix/);
  expect(screen.queryByTestId('my-day-article')).toBeNull();
  await fireEvent.press(screen.getByTestId('my-day-fold'));
  await fireEvent.press(screen.getByTestId('my-day-article'));
  expect(mockNavigate).toHaveBeenCalledWith(`/encyclopedia/arcanum/${today}`);
});

it('lists every point where the energy of the day stands, like the site', async () => {
  mockCorpus = { arcana: { [today]: { n: today, title: 'X', short: '', keywords: [], plus: [], minus: [], positions: {
    father_line: 'Аркан «X» · F · Первая фраза об отцовской линии. Вторая фраза. Третья фраза.',
    mother_line: 'Про материнскую линию.', comfort_north: 'Про точку таланта.' } } } };
  const onChapter = jest.fn();
  await render(<MyDay birth="1987-06-14" points={{ F: today, G: today, K: today }} dateKey="2026-11-10" onChapter={onChapter} />);
  await act(async () => {});
  for (const k of ['F', 'G', 'K']) expect(screen.getByTestId(`point-tab-${k}`)).toBeTruthy();
  expect(screen.getByTestId('point-card-title')).toHaveTextContent('В вашей матрице — «Духовная мужская линия рода»');
  expect(screen.getByTestId('point-card-text')).toHaveTextContent('Первая фраза об отцовской линии. Вторая фраза.');
  await fireEvent.press(screen.getByTestId('point-tab-K'));
  expect(screen.getByTestId('point-card-title')).toHaveTextContent('В вашей матрице — «Внутренняя точка таланта»');
  await fireEvent.press(screen.getByTestId('point-card-chapter'));
  expect(onChapter).toHaveBeenCalledWith('comfort');
  mockCorpus = undefined;
});
