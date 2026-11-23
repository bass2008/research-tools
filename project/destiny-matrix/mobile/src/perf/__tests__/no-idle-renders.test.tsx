import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { act, waitFor } from '@testing-library/react-native';
import { useMemo } from 'react';
import { Stack, router } from 'expo-router';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { pointsOf, computePair } from '@/lib/pair/engine';
import { addDays, dayOf, monthNumber, parseBirth, periodOf, yearOf } from '@/lib/today/model';
import { MatrixMap } from '../../components/MatrixMap';
import { PersonalChart } from '../../components/PersonalChart';
import { TodayDial } from '../../components/today/TodayDial';
import { PairDial } from '../../components/today/PairDial';
import { useRemote } from '../../state/useRemote';
import { useReadingProgress } from '../../state/useReadingProgress';
import { refreshUnread, useUnread } from '../../state/unread';

// its type declarations re-declare jest's matchers and break toHaveTextContent in every other test: loaded untyped
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { renderRouter } = require('expo-router/testing-library') as { renderRouter: (routes: Record<string, unknown>, options: { initialUrl: string }) => Promise<unknown> };

// Owner's rule (docs/mobile-requirements.md «Отклик и плавность»): a transition re-renders nothing that did not change.
// A re-rendered chart is drawn again from scratch on the UI thread; returning from the cabinet once spent 148 ms on it.
const HEAVY = ['MatrixMap', 'ChartCover', 'PersonalChart', 'TodayDial', 'PairDial'];
const mockRenders: string[] = [];
jest.mock('../PerformanceLogger', () => ({ useWhyRender: (name: string) => { mockRenders.push(name); }, usePerfState: () => {} }));
const mockApi = jest.fn(async (path: string) => path.startsWith('/notifications') ? { items: [], unread_count: 0 } : { points: POINTS });
jest.mock('../../state/AppState', () => {
  const app = { locale: 'ru', base: 'https://example.org', session: { user: { id: 1, email: 'a@b.c' } }, ready: true, version: 0,
    t: (ru: string) => ru, api: (path: string) => mockApi(path) };
  return { useApp: () => app };
});
jest.mock('../../native/cache', () => ({ cacheGeneration: () => 0, dropCache: jest.fn(), writeCache: jest.fn(async () => {}),
  readCache: jest.fn(async (key: string) => key.endsWith(':completed') ? ['soul_tasks'] : null) }));
jest.mock('expo-secure-store', () => ({ getItem: () => null, setItem: () => {}, getItemAsync: async () => '1', setItemAsync: async () => {} }));

const matrix = matrixForLocale('ru').calculate('1993-03-31', 'm');
const POINTS = pointsOf(matrix) as Record<string, number>;
const isReading = (value: unknown): value is { points: Record<string, number> } => !!value && typeof (value as { points?: unknown }).points === 'object';

function Saved() {
  const reading = useRemote('/readings/1', isReading, { private: true });
  useReadingProgress('reader-1');
  return reading.data ? <MatrixMap points={reading.data.points} luxury /> : null;
}
function Dial() {
  const birth = parseBirth('1993-03-31')!;
  const today = useMemo(() => new Date(2026, 10, 22, 12), []);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => dayOf(birth, POINTS, addDays(today, i))), [birth, today]);
  return <TodayDial points={POINTS} week={week} weekdays={week.map(() => 'ПН')} month={monthNumber(birth, 2026, 11)} year={yearOf(birth, 2026, 11)}
    period={periodOf(11)} today={today} selected={0} lit={[]} onSelectDay={() => {}} onPoint={() => {}} accessibilityLabel="dial" />;
}
// the bell's counter lives in the top bar, beside the page, as in the app
function Bell() { useUnread(); return null; }
function Tab() {
  const pair = useMemo(() => computePair('1993-03-31', '1994-12-27', 'ru'), []);
  return <>
    <Bell />
    <PersonalChart points={POINTS} luxury />
    <Saved />
    <Dial />
    <PairDial values={pair.p as Record<string, number>} labels={['a', 'b', 'c', 'd', 'e', 'f', 'g']} centre="" valuesLabel="" index={0}
      onSphere={() => {}} onPoint={() => {}} accessibilityLabel="pair" />
  </>;
}

const heavy = () => mockRenders.filter(name => HEAVY.includes(name));
// renderRouter runs fake timers; focus changes reach the motion hooks after up to 650 ms
const settle = () => act(async () => { jest.advanceTimersByTime(800); });
const visit = async () => { await act(async () => router.push('/cabinet')); await settle(); await act(async () => router.back()); await settle(); };

async function mount() {
  // the cabinet is a stack screen over the tabs, which stay mounted under it
  await renderRouter({ _layout: () => <Stack screenOptions={{ headerShown: false }} />, index: Tab, cabinet: () => null }, { initialUrl: '/' });
  await waitFor(() => expect(mockRenders).toContain('MatrixMap'));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/readings/1'));
  await settle();
  mockRenders.length = 0;
  mockApi.mockClear();
}

beforeEach(() => { mockRenders.length = 0; mockApi.mockClear(); });
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

it('re-renders no chart or dial when the cabinet opens over the tab and closes again', async () => {
  await mount();
  await visit();
  expect(heavy()).toEqual([]);
});

it('re-renders nothing when a refresh brings the same data back', async () => {
  await mount();
  jest.setSystemTime(Date.now() + 31000);
  await visit();
  // the refresh did happen: the screen asked the server again on its return
  expect(mockApi.mock.calls.filter(([path]) => path === '/readings/1')).toHaveLength(1);
  expect(heavy()).toEqual([]);
});

it('a tab press rechecks the bell without making the other screens ask again', async () => {
  await mount();
  await act(async () => refreshUnread());
  await waitFor(() => expect(mockApi.mock.calls.some(([path]) => path.startsWith('/notifications'))).toBe(true));
  await visit();
  expect(mockApi.mock.calls.filter(([path]) => path === '/readings/1')).toHaveLength(0);
  expect(heavy()).toEqual([]);
});
