import { beforeEach, expect, it, jest } from '@jest/globals';
import { isVkChallenge, requestVkCode } from '../vkSignIn';

const mockOpen = jest.fn<(url: string, redirect: string) => Promise<unknown>>();
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: (url: string, redirect: string) => mockOpen(url, redirect) }));
const challenge = { challenge: 'c'.repeat(43), url: 'https://id.vk.ru/authorize?client_id=54915115&state=s',
  params: { redirect_uri: 'vk54915115://vk.ru/blank.html' } };
beforeEach(() => { jest.clearAllMocks(); });

it('opens VK in a browser session waiting for the app scheme and returns the code for the server', async () => {
  mockOpen.mockResolvedValue({ type: 'success', url: 'vk54915115://vk.ru/blank.html?code=c%2B1&state=s&device_id=d=1&type=code_v2' });
  expect(await requestVkCode(challenge)).toEqual({ code: 'c+1', state: 's', device_id: 'd=1' });
  expect(mockOpen).toHaveBeenCalledWith(challenge.url, 'vk54915115://');
});

it.each([
  { type: 'cancel' }, { type: 'dismiss' },
  { type: 'success', url: 'vk54915115://vk.ru/blank.html?error=access_denied&state=s' },
  { type: 'success', url: 'arcanasense://pay?code=c&state=s&device_id=d' },
])('treats a closed or foreign return as no sign-in: %p', async result => {
  mockOpen.mockResolvedValue(result);
  expect(await requestVkCode(challenge)).toBeNull();
});

it.each([
  'vk54915115://vk.ru/blank.html?error=server_error&state=s',
  'vk54915115://vk.ru/blank.html?state=s&device_id=d',
])('fails a VK return without a usable code: %s', async url => {
  mockOpen.mockResolvedValue({ type: 'success', url });
  await expect(requestVkCode(challenge)).rejects.toThrow('VK ID sign-in could not be completed');
});

it.each([
  { ...challenge, url: 'https://evil.example/authorize' },
  { ...challenge, params: { redirect_uri: 'https://arcana-sense.com/api/auth/vk/callback' } },
  { ...challenge, challenge: 'short' },
])('accepts only a VK authorize link returning to its own scheme: %p', value => {
  expect(isVkChallenge(value)).toBe(false);
});
