import { beforeEach, expect, it, jest } from '@jest/globals';
import { Text } from 'react-native';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { BillingProvider, useBilling } from '../Billing';

const mockApi = jest.fn<(path: string, guard?: unknown) => Promise<unknown>>();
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

it('the App Store build never touches Google Play nor offers T-Bank: until its own billing nothing is for sale', async () => {
  mockBuild.store = 'apple';
  await render(<BillingProvider><Offer /></BillingProvider>);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/mobile/billing/status', expect.any(Function)));
  await act(async () => { await new Promise(done => setTimeout(done, 50)); });
  expect(reachedGooglePlay()).toBe(false);
  expect(screen.getByTestId('channel')).toHaveTextContent('none');
  expect(screen.getByTestId('can-buy')).toHaveTextContent('false');
});
