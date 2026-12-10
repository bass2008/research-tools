import { beforeEach, expect, it, jest } from '@jest/globals';
import { Text } from 'react-native';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { BillingProvider, useBilling } from '../Billing';
import { ApiError } from '../../native/http';

const mockApi = jest.fn<(path: string, guard?: unknown, init?: unknown) => Promise<unknown>>();
const mockApp = { ready: true, base: 'https://arcana-sense.com', locale: 'ru', session: { user: { id: 1 }, token: 't' },
  api: mockApi, t: (ru: string) => ru, invalidateAccess: jest.fn() };
jest.mock('../AppState', () => ({ useApp: () => mockApp }));
jest.mock('../useRemote', () => ({ useRemote: () => ({ data: null, loading: false, error: null }) }));
jest.mock('../../native/config', () => ({ config: { store: 'google', local: false } }));
type Listener = (value: never) => void;
const mockListeners: { purchase?: Listener; error?: Listener } = {};
const mockIap = { initConnection: jest.fn(async () => true), endConnection: jest.fn(async () => true),
  purchaseUpdatedListener: jest.fn((f: Listener) => { mockListeners.purchase = f; return { remove: jest.fn() }; }),
  purchaseErrorListener: jest.fn((f: Listener) => { mockListeners.error = f; return { remove: jest.fn() }; }),
  getStorefront: jest.fn(async () => 'de'),
  fetchProducts: jest.fn(async () => [{ id: 'single', type: 'in-app', price: 3, currency: 'EUR', displayPrice: '3,00 €' }]),
  getAvailablePurchases: jest.fn(async () => [{ purchaseToken: 'token-1', productId: 'single' }]) };
jest.mock('../../native/iap', () => ({ loadIap: async () => mockIap }));
const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
jest.mock('../../native/updates', () => ({ versionLabel: () => '1.1.1' }));

function Probe() { const b = useBilling(); return <><Text testID="channel">{b.channel}</Text><Text testID="error">{b.error}</Text></>; }
const reported = () => mockReport.mock.calls.map(([error, code]) => `${(error as Error).message} | ${code}`);
const signals = () => mockApi.mock.calls.filter(([path]) => path === '/mobile/billing/unavailable');

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.mockImplementation(async path => path === '/mobile/billing/status'
    ? { provider: 'google_play', products: [{ product_id: 'single', type: 'in-app' }], subscriptions: [] }
    : path === '/mobile/billing/restore' ? { items: [], failed: 0 } : { items: [] });
});

it('a purchase the server could not check at launch is reported, and Google Play keeps selling', async () => {
  mockApi.mockImplementation(async path => path === '/mobile/billing/status'
    ? { provider: 'google_play', products: [{ product_id: 'single', type: 'in-app' }], subscriptions: [] }
    : path === '/mobile/billing/restore' ? { items: [], failed: 1 } : { items: [] });
  await render(<BillingProvider><Probe /></BillingProvider>);
  await waitFor(() => expect(reported()).toContain('ArcanaBillingRestoreFailed unchecked | billing_restorefailed'));
  expect(screen.getByTestId('channel')).toHaveTextContent('google');
  expect(signals()).toHaveLength(0);
  const restore = mockApi.mock.calls.find(([path]) => path === '/mobile/billing/restore');
  expect(restore?.[2]).toEqual(expect.objectContaining({ timeout: 60000 }));
});

it('a Google Play error other than cancel goes to Hawk with its code', async () => {
  await render(<BillingProvider><Probe /></BillingProvider>);
  await waitFor(() => expect(mockListeners.error).toBeDefined());
  await act(async () => { mockListeners.error?.({ code: 'developer-error' } as never); });
  await act(async () => { mockListeners.error?.({ code: 'user-cancelled' } as never); });
  expect(reported()).toEqual(['ArcanaBillingPurchaseError developer-error | billing_purchaseerror']);
});

it('a charged purchase the server did not confirm goes to Hawk, and the check waits long enough', async () => {
  await render(<BillingProvider><Probe /></BillingProvider>);
  await waitFor(() => expect(mockListeners.purchase).toBeDefined());
  mockApi.mockImplementation(async path => {
    if (path === '/mobile/billing/verify') throw new ApiError(0, 'Сервер не ответил вовремя. Повторите через минуту.');
    return { items: [] };
  });
  await act(async () => { mockListeners.purchase?.({ purchaseToken: 'token-2', productId: 'single' } as never); });
  // the request layer reports a timeout itself (native/http.ts): the purchase adds no second event
  await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('Сервер не ответил вовремя. Повторите через минуту.'));
  expect(reported().filter(line => line.includes('VerifyFailed'))).toEqual([]);
  mockApi.mockImplementation(async path => {
    if (path === '/mobile/billing/verify') throw new ApiError(409, 'Покупка не соответствует аккаунту и заказу.');
    return { items: [] };
  });
  await act(async () => { mockListeners.purchase?.({ purchaseToken: 'token-3', productId: 'single' } as never); });
  await waitFor(() => expect(reported()).toContain('ArcanaBillingVerifyFailed api_409 | billing_verifyfailed'));
  const verify = mockApi.mock.calls.find(([path]) => path === '/mobile/billing/verify');
  expect(verify?.[2]).toEqual(expect.objectContaining({ timeout: 60000 }));
});

it('our own server not answering the billing status is «offline», not a broken Google Play, and nobody is mailed', async () => {
  mockApi.mockImplementation(async path => { if (path === '/mobile/billing/status') throw new ApiError(0, 'Нет связи с сервером. Проверьте интернет и повторите.'); return { items: [] }; });
  await render(<BillingProvider><Probe /></BillingProvider>);
  await waitFor(() => expect(screen.getByTestId('channel')).toHaveTextContent('offline'));
  expect(screen.getByTestId('error')).toHaveTextContent('Нет связи с сервером. Проверьте интернет и повторите.');
  expect(signals()).toHaveLength(0);
});
