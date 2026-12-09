import { expect, it } from '@jest/globals';
import { brokenReason, paymentChannel, purchaseAllowed, storeLabels, storeSells } from '../Billing';

it('Google Play does not sell in Russia; the App Store, the only way an iPhone app may sell, does', () => {
  expect(purchaseAllowed('RU', true)).toBe(false);
  expect(purchaseAllowed('RU', true, 'google')).toBe(false);
  expect(purchaseAllowed('RU', true, 'apple')).toBe(true);
  expect(purchaseAllowed('DE', true, 'apple')).toBe(true);
  expect(purchaseAllowed('DE', false, 'apple')).toBe(false);
  expect(purchaseAllowed(null, true, 'apple')).toBe(false);
});

it('RuStore pays through T-Bank; the Google build through T-Bank only for a Russian Google Play profile, never as a fallback', () => {
  expect(paymentChannel('google', 'DE', true)).toBe('google');
  expect(paymentChannel('google', 'RU', true)).toBe('tbank');
  expect(paymentChannel('google', 'RU', false)).toBe('tbank');
  // Google Play off on the server, its products missing, the country unknown: a loud failure, not the bank
  expect(paymentChannel('google', 'DE', false)).toBe('broken');
  expect(paymentChannel('google', 'NL', false)).toBe('broken');
  expect(paymentChannel('google', null, true)).toBe('broken');
  expect(paymentChannel('google', null, false, false)).toBe('pending');
  expect(paymentChannel('rustore', null, false)).toBe('tbank');
  expect(paymentChannel('rustore', null, false, false)).toBe('tbank');
  expect(paymentChannel('apple', 'RU', true)).toBe('apple');
  expect(paymentChannel('apple', 'DE', false)).toBe('none');
});

it('a failure names our side first: the server switch, then Google Play, the country, the products', () => {
  expect(brokenReason(null, true, null, 0)).toBe('server_off');
  expect(brokenReason('app_store', false, 'NL', 0)).toBe('server_off');
  expect(brokenReason('google_play', true, null, 0)).toBe('billing_error');
  expect(brokenReason('google_play', false, null, 3)).toBe('no_country');
  expect(brokenReason('google_play', false, 'NL', 0)).toBe('no_products');
});

it('the store sells only once connected and only the products it has fetched; the test store only in a local build', () => {
  expect(storeSells('google_play', true, 3, false)).toBe(true);
  expect(storeSells('google_play', true, 0, false)).toBe(false);
  expect(storeSells('google_play', false, 3, false)).toBe(false);
  expect(storeSells(null, true, 3, false)).toBe(false);
  expect(storeSells('mock', true, 0, true)).toBe(true);
  expect(storeSells('mock', true, 3, false)).toBe(false);
});

it('during the sale the store subscription shows its offer price and the base plan crossed beside it', () => {
  const month = { id: 'month', displayPrice: '€8.00', subscriptionOffers: [
    { id: 'newyear', basePlanIdAndroid: 'quarterly', displayPrice: '€5.00' }, { id: 'base', basePlanIdAndroid: 'quarterly', displayPrice: '€8.00' }] };
  const single = { id: 'single_ny', displayPrice: '€3.00' };
  const products = [month, single] as never;
  const sold = [{ product_id: 'month', type: 'subs', sku: 'month', offer: 'newyear' }, { product_id: 'single', type: 'in-app', sku: 'single_ny' }] as never;
  expect(storeLabels(products, sold, 'month')).toEqual({ price: '€5.00', regular: '€8.00' });
  expect(storeLabels(products, sold, 'single')).toEqual({ price: '€3.00', regular: null });
  const after = [{ product_id: 'month', type: 'subs', sku: 'month' }] as never;
  expect(storeLabels(products, after, 'month')).toEqual({ price: '€8.00', regular: null });
});
