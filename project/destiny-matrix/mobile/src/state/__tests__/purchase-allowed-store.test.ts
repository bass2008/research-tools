import { expect, it } from '@jest/globals';
import { purchaseAllowed } from '../Billing';

it('Google Play does not sell in Russia; the App Store, the only way an iPhone app may sell, does', () => {
  expect(purchaseAllowed('RU', true)).toBe(false);
  expect(purchaseAllowed('RU', true, 'google')).toBe(false);
  expect(purchaseAllowed('RU', true, 'apple')).toBe(true);
  expect(purchaseAllowed('DE', true, 'apple')).toBe(true);
  expect(purchaseAllowed('DE', false, 'apple')).toBe(false);
  expect(purchaseAllowed(null, true, 'apple')).toBe(false);
});
