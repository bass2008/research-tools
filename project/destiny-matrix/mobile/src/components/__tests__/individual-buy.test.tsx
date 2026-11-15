import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import Individual from '../../app/(tabs)/individual';
import Buy from '../../app/buy';
import { IndividualRow } from '../IndividualRow';

const BASE = 'https://arcana-sense.com';
let mockCanPurchase = false;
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
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), navigate: (...a: unknown[]) => mockNavigate(...a) }, useLocalSearchParams: () => ({}) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', base: BASE, session: null, t: (ru: string) => ru }) }));
jest.mock('../../state/Me', () => ({ useMe: () => ({ me: { birth: '1993-03-31', sex: 'f' } }) }));
jest.mock('../../state/Billing', () => ({ useBilling: () => ({ canPurchase: mockCanPurchase, price: () => null }) }));
jest.mock('../../state/useRemote', () => ({ useRemote: (path: string | null) => ({ data: path ? TARIFFS[path] : undefined, loading: false, offline: false, reload: () => {} }) }));
jest.mock('../AppLink', () => ({ useNavigate: () => async (href: string) => { mockOpen(href); } }));
jest.mock('../../state/useProductAccess', () => ({ useProductAccess: () => mockAccess }));


beforeEach(() => { mockCanPurchase = false; mockAccess = { unlimited: false, until: null }; mockOpen.mockClear(); delete (TARIFFS['/tariffs'] as Record<string, unknown>).payment_providers; mockPush.mockClear(); mockNavigate.mockClear(); (WebBrowser.openBrowserAsync as jest.Mock).mockClear(); });

it('prices the sets of «Для вас» with the site ladder and orders them on the site', async () => {
  await render(<Individual />);
  expect(screen.getByTestId('individual-set-one')).toHaveTextContent(/1\s990 ₽/);
  expect(screen.getByTestId('individual-set-couple')).toHaveTextContent(/3\s590 ₽/);
  await fireEvent.press(screen.getByTestId('individual-kind-pair'));
  await fireEvent.press(screen.getByTestId('individual-choose-one'));
  await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(`${BASE}/ru/individual?pair=1#order`));
  // the kind belongs to the single reading only: the ready sets stay the site's
  await fireEvent.press(screen.getByTestId('individual-choose-selfYear'));
  await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(expect.stringMatching(/\/ru\/individual\?personal=1&year=1&y=\d{4}#order$/)));
  await fireEvent.press(screen.getByTestId('individual-choose-couple'));
  await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(`${BASE}/ru/individual?personal=2&pair=1#order`));
  await fireEvent.press(screen.getByTestId('individual-kind-year'));
  await fireEvent.press(screen.getByTestId('individual-choose-one'));
  await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(expect.stringMatching(/\/ru\/individual\?year=1&y=\d{4}#order$/)));
  await fireEvent.press(screen.getByTestId('individual-kind-child'));
  await fireEvent.press(screen.getByTestId('individual-choose-one'));
  await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(`${BASE}/ru/individual?personal=1&for=child#order`));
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

it('says there is no payment for the region when individual orders are not payable, as the site does', async () => {
  const terms = TARIFFS['/individual-orders/terms'] as Record<string, unknown>;
  terms.payable = false;
  const view = await render(<Individual />);
  expect(screen.getByTestId('individual-region')).toHaveTextContent(/нет доступной оплаты/);
  await view.unmount();
  await render(<Buy />);
  expect(screen.getByTestId('buy-individual-region')).toBeTruthy();
  delete terms.payable;
});
