import { beforeEach, expect, it, jest } from '@jest/globals';
import { Text } from 'react-native';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { BillingProvider, useBilling } from '../Billing';

const mockApi = jest.fn<(path: string, guard?: unknown, init?: unknown) => Promise<unknown>>();
const mockApp = { ready: true, base: 'https://arcana-sense.com', locale: 'ru', session: { user: { id: 1 }, token: 't' },
  api: mockApi, t: (ru: string) => ru, invalidateAccess: jest.fn() };
jest.mock('../AppState', () => ({ useApp: () => mockApp }));
jest.mock('../useRemote', () => ({ useRemote: () => ({ data: null, loading: false, error: null }) }));
const mockBuild = { store: 'google', local: false };
jest.mock('../../native/config', () => ({ get config() { return mockBuild; } }));
const mockIap = { initConnection: jest.fn(async () => true), endConnection: jest.fn(async () => true),
  purchaseUpdatedListener: jest.fn(() => ({ remove: jest.fn() })), purchaseErrorListener: jest.fn(() => ({ remove: jest.fn() })),
  getStorefront: jest.fn(async () => 'de'), fetchProducts: jest.fn(async () => []), getAvailablePurchases: jest.fn(async () => []) };
jest.mock('expo-iap', () => mockIap);

function Probe() { const b = useBilling(); return <><Text testID="channel">{b.channel}</Text><Text testID="error">{b.error}</Text></>; }
beforeEach(() => {
  jest.clearAllMocks(); mockBuild.store = 'google';
  mockApi.mockImplementation(async path => path === '/mobile/billing/status'
    ? { provider: 'google_play', products: [{ product_id: 'single', type: 'in-app' }], subscriptions: [] }
    : { items: [] });
});

// jest has no dynamic import(): reaching Google Play shows as a connection or as the failed import of its SDK
const reachedGooglePlay = () => mockIap.initConnection.mock.calls.length > 0 || screen.getByTestId('error').props.children !== '';

it('the Google Play build connects to Google Play when the server sells there', async () => {
  await render(<BillingProvider><Probe /></BillingProvider>);
  await waitFor(() => expect(reachedGooglePlay()).toBe(true));
});

it('the RuStore build never touches Google Play and sells through T-Bank', async () => {
  mockBuild.store = 'rustore';
  await render(<BillingProvider><Probe /></BillingProvider>);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/mobile/billing/status', expect.any(Function)));
  await act(async () => { await new Promise(done => setTimeout(done, 50)); });
  expect(reachedGooglePlay()).toBe(false);
  expect(screen.getByTestId('channel')).toHaveTextContent('tbank');
});

function Offer() { const b = useBilling(); return <><Text testID="channel">{b.channel}</Text><Text testID="can-buy">{String(b.canBuy)}</Text>
  <Text testID="error">{b.error}</Text></>; }

it('the App Store build never offers T-Bank: while the server does not sell in the App Store nothing is for sale', async () => {
  mockBuild.store = 'apple';
  mockApi.mockImplementation(async path => path === '/mobile/billing/status?store=apple' ? { provider: null, products: [], subscriptions: [] } : { items: [] });
  await render(<BillingProvider><Offer /></BillingProvider>);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/mobile/billing/status?store=apple', expect.any(Function)));
  await act(async () => { await new Promise(done => setTimeout(done, 50)); });
  expect(reachedGooglePlay()).toBe(false);
  expect(screen.getByTestId('channel')).toHaveTextContent('none');
  expect(screen.getByTestId('can-buy')).toHaveTextContent('false');
});

it('the App Store build asks for the App Store and reaches StoreKit when the server sells there', async () => {
  mockBuild.store = 'apple';
  mockApi.mockImplementation(async path => path === '/mobile/billing/status?store=apple'
    ? { provider: 'app_store', products: [{ product_id: 'single', type: 'in-app' }], subscriptions: [] } : { items: [] });
  await render(<BillingProvider><Offer /></BillingProvider>);
  await waitFor(() => expect(reachedGooglePlay()).toBe(true));
  expect(mockApi).not.toHaveBeenCalledWith('/mobile/billing/status', expect.any(Function));
});

it('the Google Play build ignores an App Store answer', async () => {
  mockApi.mockImplementation(async path => path === '/mobile/billing/status'
    ? { provider: 'app_store', products: [{ product_id: 'single', type: 'in-app' }], subscriptions: [] } : { items: [] });
  await render(<BillingProvider><Offer /></BillingProvider>);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/mobile/billing/status', expect.any(Function)));
  await act(async () => { await new Promise(done => setTimeout(done, 50)); });
  expect(reachedGooglePlay()).toBe(false);
});

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => 'DE'), setItemAsync: jest.fn(async () => {}) }));

function Order({ order }: { order: Parameters<ReturnType<typeof useBilling>['purchaseOrder']>[0] }) {
  const b = useBilling();
  return <><Text testID="channel">{b.channel}</Text><Text testID="buy" onPress={() => { void b.purchaseOrder(order); }}>buy</Text></>;
}

it('the test store pays the site’s individual order and opens the payment screen as after the bank', async () => {
  mockBuild.local = true;
  const order = { order_id: 'o1', product_id: 'individual_1990', obfuscated_account_id: 'a', obfuscated_profile_id: 'o1', amount: 1990 };
  mockApi.mockImplementation(async (path: string) => path === '/mobile/billing/status'
    ? { provider: 'mock', products: [{ product_id: 'single', type: 'in-app', sku: 'single_ny' }], subscriptions: [] }
    : path === '/mobile/billing/mock'
      ? { order_id: 'o1', reading_id: null, state: 'purchased', access: true, expires_at: null, auto_renewing: false, finalized: true, product_id: 'individual_1990' }
      : { items: [] });
  await render(<BillingProvider><Order order={order} /></BillingProvider>);
  await waitFor(() => expect(screen.getByTestId('channel')).toHaveTextContent('google'));
  await act(async () => { screen.getByTestId('buy').props.onPress(); });
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/payment?order=o1'));
  expect(mockApi).toHaveBeenCalledWith('/mobile/billing/mock', expect.any(Function), { method: 'POST', body: { order_id: 'o1', state: 'purchased' } });
  mockBuild.local = false;
});
