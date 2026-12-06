import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import Buy from '../../app/buy';
import { PurchaseOffer } from '../PurchaseOffer';

const TARIFFS: Record<string, unknown> = {
  '/tariffs': { items: [
    { id: 'single', name: 'Full reading', price: 25000, regular_price: 39000, scope: ['single'], period_days: null, products: ['personal'], per_reading: true },
    { id: 'month', name: '3-month subscription', price: 39000, regular_price: 59000, scope: ['single', 'all'], period_days: 90, products: ['*'], per_reading: false },
  ] },
  '/tariffs?product=pair': { items: [] },
  '/individual-orders/terms': { prices: { first: 1290, second: 1890, third: 2290, next: 790, after_three: 750 }, bought: 0, max_days: 3 },
};
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useLocalSearchParams: () => ({}), useFocusEffect: () => {}, usePathname: () => '/', useNavigation: () => ({ setParams: jest.fn() }) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'en', base: 'https://arcana-sense.com', session: null, t: (_ru: string, en: string) => en }) }));
jest.mock('../../state/Me', () => ({ useMe: () => ({ me: { birth: '1993-03-31', sex: 'f' } }) }));
jest.mock('../../state/Billing', () => ({ useBilling: () => ({ canPurchase: true, channel: 'google',
  price: (id: string) => id === 'month' ? '€5.00' : '€3.00', regular: (id: string) => id === 'month' ? '€8.00' : null }) }));
jest.mock('../../state/unread', () => ({ useUnread: () => 0 }));
jest.mock('../../state/useRemote', () => ({ useRemote: (path: string | null) => ({ data: path ? TARIFFS[path] : undefined, loading: false, offline: false, reload: () => {} }) }));
jest.mock('../AppLink', () => ({ useNavigate: () => async () => {} }));
jest.mock('../../state/useProductAccess', () => ({ useProductAccess: () => ({ unlimited: false, until: null }) }));

const shown = () => screen.queryAllByText(/./).map(n => ([] as unknown[]).concat(n.props.children).filter(x => typeof x === 'string').join(''));

it('through Google Play the subscription card tells its own terms: it renews by itself at the regular price', async () => {
  await render(<Buy />);
  const texts = shown();
  expect(texts).toContain('✓  Renews automatically: €8.00 every 3 months');
  expect(texts).toContain('✓  Cancel anytime in Google Play');
  expect(texts.join(' ')).not.toMatch(/No automatic charges/i);
  expect(screen.getByTestId('buy-was-month')).toBeTruthy();
  // the individual order is paid in the store's currency on its landing: no rouble price on this card
  expect(texts.join(' ')).not.toMatch(/₽/);
});

it('the sale offer of the store subscription names its first period and the renewal at the regular price', async () => {
  await render(<PurchaseOffer sku="month" price="€5.00" regular="€8.00" busy={false} onPress={async () => {}} />);
  expect(screen.getByText(/€5\.00 for the first 3 months, then renews automatically at €8\.00 every 3 months/)).toBeTruthy();
  expect(screen.getByTestId('purchase-was-month')).toBeTruthy();
});
