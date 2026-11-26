import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import Individual from '../../app/(tabs)/individual';
import Buy from '../../app/buy';
import { TopBar } from '../TopBar';
import { DEFAULT_TABLE } from '@/lib/individualPricing';
import { IndividualRow } from '../IndividualRow';
import { NavigationRouteContext } from 'expo-router/react-navigation';

const BASE = 'https://arcana-sense.com';
let mockCanPurchase = false;
let mockChannel: 'google' | 'tbank' | undefined;
let mockPathname = '/';
let mockSession: Record<string, unknown> | null = null;
let mockAccess = { unlimited: false, until: null as string | null };
const mockOpen = jest.fn();
const mockPush = jest.fn(), mockNavigate = jest.fn();
const TARIFFS: Record<string, unknown> = {
  '/tariffs': { items: [
    { id: 'single', name: 'Полный разбор одной даты', price: 39000, scope: ['single'], period_days: null, products: ['personal'], per_reading: true },
    { id: 'month', name: 'Подписка на 3 месяца', price: 59000, scope: ['single', 'all'], period_days: 90, products: ['*'], per_reading: false },
  ] },
  '/tariffs?product=pair': { items: [{ id: 'pair', name: 'Совместимость пары', price: 39000, scope: ['single'], period_days: null, products: ['pair'], per_reading: true }] },
  '/individual-orders/terms': { prices: { first: 1990, second: 2990, third: 3590, next: 1190, after_three: 1190 }, bought: 0, max_days: 3 },
};
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), navigate: (...a: unknown[]) => mockNavigate(...a), dismissTo: (...a: unknown[]) => mockNavigate(...a) }, useLocalSearchParams: () => mockParams, useFocusEffect: () => {}, usePathname: () => mockPathname, useNavigation: () => ({ setParams: jest.fn() }) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', base: BASE, session: mockSession, t: (ru: string) => ru }) }));
jest.mock('../../state/Me', () => ({ useMe: () => ({ me: { birth: '1993-03-31', sex: 'f' } }) }));
jest.mock('../../state/Billing', () => ({ useBilling: () => ({ canPurchase: mockCanPurchase, channel: mockChannel, price: () => null }) }));
jest.mock('../../state/unread', () => ({ useUnread: () => 0 }));
jest.mock('../../state/useRemote', () => ({ useRemote: (path: string | null) => ({ data: path ? TARIFFS[path] : undefined, loading: false, offline: false, reload: () => {} }) }));
jest.mock('../AppLink', () => ({ useNavigate: () => async (href: string) => { mockOpen(href); } }));
jest.mock('../../state/useProductAccess', () => ({ useProductAccess: () => mockAccess }));


beforeEach(() => { mockSession = null; delete TARIFFS['/individual-readings?page=1&page_size=100']; mockParams = {}; mockCanPurchase = false; mockChannel = undefined; mockPathname = '/'; delete (TARIFFS['/individual-orders/terms'] as Record<string, unknown>).table; mockAccess = { unlimited: false, until: null }; mockOpen.mockClear(); delete (TARIFFS['/tariffs'] as Record<string, unknown>).payment_providers; mockPush.mockClear(); mockNavigate.mockClear(); (WebBrowser.openBrowserAsync as jest.Mock).mockClear(); });

it('opens «Для вас» as the site’s own /individual in the app window, with the set a link carries', async () => {
  const view = await render(<Individual />);
  expect(screen.getByTestId('web-window')).toHaveTextContent(`${BASE}/api/mobile/web-session?next=${encodeURIComponent('/ru/individual')}`);
  await view.unmount();
  mockParams = { personal: '1', year: '1', y: '2027' };
  await render(<Individual />);
  expect(screen.getByTestId('web-window')).toHaveTextContent(`${BASE}/api/mobile/web-session?next=${encodeURIComponent('/ru/individual?personal=1&year=1&y=2027')}`);
});

it('sends «Купить» to the site without Google Play and to the app checkout with it', async () => {
  const view = await render(<Buy />);
  await fireEvent.press(screen.getByTestId('buy-single'));
  await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(`${BASE}/ru/pay/single`));
  await fireEvent.press(screen.getByTestId('buy-pair'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/compatibility'));
  await fireEvent.press(screen.getByTestId('buy-individual'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/individual'));
  await view.unmount();
  mockCanPurchase = true;
  await render(<Buy />);
  await fireEvent.press(screen.getByTestId('buy-single'));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/purchase?product=single&birth=1993-03-31&sex=f'));
  await fireEvent.press(screen.getByTestId('buy-month'));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/purchase?product=month'));
});

it('tells a subscriber there is nothing automatic to buy and a region without payment that it cannot pay', async () => {
  mockAccess = { unlimited: true, until: '2027-02-10T00:00:00Z' };
  const view = await render(<Buy />);
  expect(screen.getByTestId('buy-subscribed')).toHaveTextContent(/до 10 февраля 2027/);
  expect(screen.queryByTestId('buy-single')).toBeNull();
  expect(screen.getByTestId('buy-individual')).toBeTruthy();
  await view.unmount();
  mockAccess = { unlimited: false, until: null };
  (TARIFFS['/tariffs'] as Record<string, unknown>).payment_providers = [];
  await render(<Buy />);
  expect(screen.getByTestId('buy-unavailable')).toBeTruthy();
  expect(screen.queryByTestId('buy-month')).toBeNull();
});

it('shows an individual reading as the site cabinet does: a reading in progress has no link', async () => {
  const pending = { id: 7, kind: 'personal' as const, product: 'personal', status: 'pending' as const, title: null, year: 2027,
    created_at: '2026-11-15T00:00:00Z', href: '/matrix/individual/7', inputs: { birth: '1990-05-14', sex: 'f' } };
  const view = await render(<IndividualRow row={pending} />);
  expect(screen.getByTestId('individual-mine-7')).toHaveTextContent(/Пишем ваш разбор на 2027 год/);
  expect(screen.getByTestId('individual-mine-7')).toHaveTextContent(/14 мая 1990/);
  expect(screen.getByTestId('individual-mine-7')).toHaveTextContent(/Личный разбор на 2027 год/);
  await fireEvent.press(screen.getByTestId('individual-mine-7'));
  expect(mockOpen).not.toHaveBeenCalled();
  await view.unmount();
  await render(<IndividualRow row={{ ...pending, status: 'done', title: 'Ваш 2027 год', year: null }} />);
  expect(screen.getByTestId('individual-mine-7')).toHaveTextContent(/Ваш 2027 год/);
  await fireEvent.press(screen.getByTestId('individual-mine-7'));
  expect(mockOpen).toHaveBeenCalledWith(`${BASE}/ru/matrix/individual/7`);
});

it('shows in «Купить» the price the server counted for this buyer, as the site does', async () => {
  const terms = TARIFFS['/individual-orders/terms'] as Record<string, unknown>;
  const view = await render(<Buy />);
  expect(screen.getByText(/от 1\s990\s₽/)).toBeTruthy();
  await view.unmount();
  terms.table = { after_three: true, rows: [{ n: 1, mine: 1190 }], discount: { personal: 0, pair: 0 } };
  await render(<Buy />);
  expect(screen.getByText(/от 1\s190\s₽/)).toBeTruthy();
  delete terms.table;
});

it('says in «Купить» there is no payment for the region when individual orders are not payable, as the site does', async () => {
  const terms = TARIFFS['/individual-orders/terms'] as Record<string, unknown>;
  terms.payable = false;
  await render(<Buy />);
  expect(screen.getByTestId('buy-individual-region')).toBeTruthy();
  delete terms.payable;
});

// «Купить» of the site's landing shows /pay?for=all (web/components/ui/BuyButton.tsx): the «Для вас» tab is that landing
it('sends «Купить» of the «Для вас» tab to everything, the gold section too', async () => {
  // the bar knows its tab from the route it stands on
  const view = await render(<NavigationRouteContext.Provider value={{ key: 'individual-1', name: 'individual' } as never}><TopBar /></NavigationRouteContext.Provider>);
  await fireEvent.press(screen.getByTestId('top-buy'));
  expect(mockPush).toHaveBeenCalledWith('/buy?for=all');
  await view.unmount();
  await render(<NavigationRouteContext.Provider value={{ key: 'index-1', name: 'index' } as never}><TopBar /></NavigationRouteContext.Provider>);
  await fireEvent.press(screen.getByTestId('top-buy'));
  expect(mockPush).toHaveBeenLastCalledWith('/buy');
});

it('a guest signs in to the app before the site’s /pay opens, and comes back to «Купить»', async () => {
  mockChannel = 'tbank';
  mockParams = { for: 'all' };
  await render(<Buy />);
  expect(screen.queryByTestId('web-window')).toBeNull();
  await fireEvent.press(screen.getByTestId('buy-sign-in'));
  expect(mockPush).toHaveBeenLastCalledWith(`/login?returnTo=${encodeURIComponent('/buy?for=all')}`);
});

it('opens the site’s /pay?for=all for T-Bank when asked for everything, plain /pay otherwise', async () => {
  mockChannel = 'tbank';
  mockSession = { user: { id: 1, email: 'buyer@example.ru' }, token: 'session' };
  mockParams = { for: 'all' };
  const view = await render(<Buy />);
  expect(screen.getByTestId('web-window')).toHaveTextContent(`${BASE}/api/mobile/web-session?next=${encodeURIComponent('/ru/pay?for=all')}`);
  await view.unmount();
  mockParams = {};
  await render(<Buy />);
  expect(screen.getByTestId('web-window')).toHaveTextContent(`${BASE}/api/mobile/web-session?next=${encodeURIComponent('/ru/pay')}`);
});

it('crosses the regular price of the gold card after three paid readings, as the site does', async () => {
  const view = await render(<Buy />);
  expect(screen.getByTestId('buy-individual')).toHaveTextContent(/от 1\s990/);
  expect(screen.queryByTestId('buy-individual-was')).toBeNull();
  await view.unmount();
  (TARIFFS['/individual-orders/terms'] as Record<string, unknown>).table = { ...DEFAULT_TABLE, after_three: true,
    rows: DEFAULT_TABLE.rows.map((r) => ({ ...r, mine: r.after_three })), discount: { personal: 0, pair: 0 } };
  await render(<Buy />);
  expect(screen.getByTestId('buy-individual')).toHaveTextContent(/от 1\s190/);
  expect(screen.getByTestId('buy-individual-was')).toHaveTextContent(/1\s990/);
});

const READY = { id: 7, kind: 'personal', product: 'personal', status: 'done', title: 'Добродетель, которой нет в колоде', year: null,
  created_at: '2026-11-15T00:00:00Z', approved_at: '2026-11-16T00:00:00Z', href: '/matrix/individual/5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f',
  inputs: { birth: '1992-08-12', sex: 'f' } };

it('shows «Для вас» as the ordered readings with the cabinet’s «+» for someone who ordered', async () => {
  mockSession = { user: { id: 1, email: 'buyer@example.ru' }, token: 'session' };
  TARIFFS['/individual-readings?page=1&page_size=100'] = { items: [READY], total: 1 };
  await render(<Individual />);
  expect(screen.getByTestId('individual-mine-7')).toBeTruthy();
  expect(screen.queryByTestId('web-window')).toBeNull();
  // the page's «+» is the cabinet's: three products, the individual one opens the landing on the «Для вас» tab
  await fireEvent.press(screen.getByTestId('new-reading'));
  await fireEvent.press(screen.getByTestId('new-reading-individual'));
  expect(mockNavigate).toHaveBeenCalledWith('/individual?landing=1');
});

it('«+ → Индивидуальный разбор» opens the landing on the tab for someone who has ordered', async () => {
  mockSession = { user: { id: 1, email: 'buyer@example.ru' }, token: 'session' };
  TARIFFS['/individual-readings?page=1&page_size=100'] = { items: [READY], total: 1 };
  mockParams = { landing: '1' };
  await render(<Individual />);
  expect(screen.queryByTestId('individual-mine-7')).toBeNull();
  expect(screen.getByTestId('web-window')).toHaveTextContent(`${BASE}/api/mobile/web-session?next=${encodeURIComponent('/ru/individual')}`);
});

it('keeps the landing for someone who has not ordered yet and for a link with a set', async () => {
  mockSession = { user: { id: 1, email: 'buyer@example.ru' }, token: 'session' };
  TARIFFS['/individual-readings?page=1&page_size=100'] = { items: [], total: 0 };
  const view = await render(<Individual />);
  expect(screen.getByTestId('web-window')).toHaveTextContent(`${BASE}/api/mobile/web-session?next=${encodeURIComponent('/ru/individual')}`);
  await view.unmount();
  TARIFFS['/individual-readings?page=1&page_size=100'] = { items: [READY], total: 1 };
  mockParams = { personal: '1', year: '1', y: '2027' };
  await render(<Individual />);
  expect(screen.getByTestId('web-window')).toHaveTextContent(`${BASE}/api/mobile/web-session?next=${encodeURIComponent('/ru/individual?personal=1&year=1&y=2027')}`);
});
