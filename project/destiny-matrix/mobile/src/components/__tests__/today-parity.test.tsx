import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, type RenderResult } from '@testing-library/react-native';
import path from 'node:path';
import type { ReactTestRendererJSON } from 'react-test-renderer';
import { todayData } from '@/lib/today/data';
import { chartPoints } from '@/lib/today/model';
import site from './fixtures/today-site.json';
import { MyDay } from '../MyDay';
import { CloseDay } from '../today/CloseDay';
import { PairOffer } from '../today/PairOffer';
import { PairWeek } from '../today/PairWeek';
import { Birthdays } from '../today/Birthdays';

// The same day on the site (e2e/test_today_parity.py captures its cards) and in the app:
// every line a site card shows must be in the app card, except the agreed differences below.
const ME = '1993-03-31', DATE_KEY = '2026-11-13';
const CLOSE = { id: 'p2', name: 'Близкий 2', birth: '1990-11-14', saved: false };
const ANYA = { id: 'p1', name: 'Аня', birth: '1996-02-05', saved: false };

// docs/today-tab.md «Приложение: отличия от сайта»
const AGREED: Record<string, string[]> = {
  'personal.tomorrow': ['Показать →'],
  'pair.close': ['Изменить', 'Убрать'],
};

let mockCorpus: unknown = null;
const mockApi = async () => mockCorpus;
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', session: null, base: 'https://arcana-sense.com', t: (ru: string) => ru, api: mockApi }) }));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn(), push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('../AppLink', () => ({ useNavigate: () => async () => {} }));
jest.mock('../../state/Billing', () => ({ useBilling: () => ({ canPurchase: true, canBuy: true, price: () => null }) }));
jest.mock('../../state/useProductAccess', () => ({ useProductAccess: () => ({ unlimited: false, loading: false }) }));
jest.mock('../../state/useRemote', () => ({
  useRemote: (p: string | null) => ({ data: p === '/individual-orders/terms' ? { prices: { first: 1990 }, max_days: 3 } : undefined, loading: false, offline: false, reload: () => {} }),
}));

const norm = (s: string) => s.replace(/[\s  ]+/g, ' ').trim();

function texts(node: ReactTestRendererJSON | string | null): string[] {
  if (node === null) return [];
  if (typeof node === 'string') return [node];
  return (node.children ?? []).flatMap(child => texts(child as ReactTestRendererJSON | string));
}

function find(node: ReactTestRendererJSON | ReactTestRendererJSON[] | null, id: string): ReactTestRendererJSON | null {
  if (!node) return null;
  if (Array.isArray(node)) { for (const n of node) { const f = find(n, id); if (f) return f; } return null; }
  if (node.props?.testID === id) return node;
  for (const child of node.children ?? []) if (typeof child !== 'string') { const f = find(child, id); if (f) return f; }
  return null;
}

function missing(view: RenderResult, id: string, key: string, moment: 'day' | 'evening') {
  const box = find(view.toJSON() as ReactTestRendererJSON, id);
  const pieces = texts(box).map(norm);
  const joined = [pieces.join(''), pieces.join(' ')].map(norm);
  const lines = (site as Record<string, Record<string, string[]>>)[moment][key].map(norm);
  return lines.filter(line => !(AGREED[key] ?? []).includes(line) && !joined.some(all => all.includes(line)));
}

async function at(moment: 'day' | 'evening', ui: React.ReactElement) {
  jest.setSystemTime(new Date(2026, 10, 13, moment === 'day' ? 11 : 20, 0, 0));
  const view = await render(ui);
  return view;
}

beforeAll(() => {
  const cwd = process.cwd();
  process.chdir(path.resolve(__dirname, '../../../../web'));
  mockCorpus = todayData('ru');
  process.chdir(cwd);
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterAll(() => { jest.useRealTimers(); });

describe.each(['day', 'evening'] as const)('the app shows what the site shows · %s', moment => {
  it('«Мой день» unfolded, «Точка дня» and «Завтра»', async () => {
    const view = await at(moment, <MyDay birth={ME} points={chartPoints(ME)} dateKey={DATE_KEY} />);
    await screen.findAllByText(/Время на себя/);
    await fireEvent.press(screen.getByTestId('my-day-fold'));
    expect(missing(view, 'my-day-card', 'personal.caption', moment)).toEqual([]);
    expect(missing(view, 'my-day-no-point', 'personal.point', moment)).toEqual([]);
    if (moment === 'evening') expect(missing(view, 'my-day-evening', 'personal.tomorrow', moment)).toEqual([]);
  });

  it('the day of someone close, the couple offer, the week and birthdays', async () => {
    const view = await at(moment, <>
      <CloseDay person={CLOSE} dateKey={DATE_KEY} />
      <PairOffer a={{ id: 'me', name: 'Я', birth: ME, me: true }} b={CLOSE} people={2} dateKey={DATE_KEY} />
      <PairWeek dateKey={DATE_KEY} people={[{ id: 'me', name: 'Я', birth: ME, me: true }, ANYA, CLOSE]} chosen={CLOSE.id} />
      <Birthdays dateKey={DATE_KEY} people={[ANYA, CLOSE]} />
    </>);
    await screen.findAllByText(/Повешенный/);
    await fireEvent.press(screen.getByTestId('close-day-both'));
    expect(missing(view, 'close-day', 'pair.close', moment)).toEqual([]);
    expect(missing(view, 'pair-full', 'pair.offer', moment)).toEqual([]);
    expect(missing(view, 'pair-week-detail', 'pair.week', moment)).toEqual([]);
    expect(missing(view, 'pair-birthdays', 'pair.birthdays', moment)).toEqual([]);
  });
});
