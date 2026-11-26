import { beforeEach, expect, it, jest } from '@jest/globals';
import { rememberSignupReturn, takeSignupReturn } from '../signupReturn';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  setItemAsync: async (key: string, value: string) => { mockStore.set(key, value); },
  getItemAsync: async (key: string) => mockStore.get(key) ?? null,
  deleteItemAsync: async (key: string) => { mockStore.delete(key); },
}));
beforeEach(() => mockStore.clear());

it('returns once to where the registration began', async () => {
  await rememberSignupReturn('/buy');
  await expect(takeSignupReturn()).resolves.toBe('/buy');
  await expect(takeSignupReturn()).resolves.toBe('/account');
});

it('keeps a checkout with its dates', async () => {
  await rememberSignupReturn('/purchase?product=pair&a=1987-06-14&b=1992-08-12');
  await expect(takeSignupReturn()).resolves.toBe('/purchase?product=pair&a=1987-06-14&b=1992-08-12');
});

it('a letter older than its day of validity, an unknown screen or nothing remembered lead to the cabinet', async () => {
  await rememberSignupReturn('/buy');
  await expect(takeSignupReturn(Date.now() + 25 * 3600_000)).resolves.toBe('/account');
  await rememberSignupReturn('https://evil.example/');
  await expect(takeSignupReturn()).resolves.toBe('/account');
  mockStore.set('arcana.signup-return', 'not json');
  await expect(takeSignupReturn()).resolves.toBe('/account');
  await expect(takeSignupReturn()).resolves.toBe('/account');
});
