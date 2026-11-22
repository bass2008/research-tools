import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { PING_TIMEOUT, STANDS, basicFor, ping } from '../stands';

jest.mock('../config', () => ({ config: { apiBase: 'https://arcana-sense.com', basic: '', localBase: 'http://192.168.0.95:3000', testBasic: 'dGVzdDpwYXNz' } }));

const originalFetch = globalThis.fetch;
let fetchMock: jest.Mock<typeof fetch>;
const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body } as Response);

beforeEach(() => { fetchMock = jest.fn<typeof fetch>(); globalThis.fetch = fetchMock as typeof fetch; });
afterEach(() => { globalThis.fetch = originalFetch; jest.useRealTimers(); });

it('lists the three fixed stands: the home computer, the test stand and production', () => {
  expect(STANDS.map(s => [s.id, s.base])).toEqual([
    ['local', 'http://192.168.0.95:3000'], ['test', 'https://test.arcana-sense.com'], ['prod', 'https://arcana-sense.com']]);
});

it('takes a stand as up only when its health/ping answers «ok», sending the test password to the test stand', async () => {
  fetchMock.mockResolvedValueOnce(answer(200, { ok: true }));
  await expect(ping('https://test.arcana-sense.com')).resolves.toBe(true);
  expect(fetchMock.mock.calls[0][0]).toBe('https://test.arcana-sense.com/api/health/ping');
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'omit', headers: { Authorization: 'Basic dGVzdDpwYXNz' } });
  fetchMock.mockResolvedValueOnce(answer(502, { ok: true }));
  await expect(ping('https://arcana-sense.com')).resolves.toBe(false);
  fetchMock.mockResolvedValueOnce(answer(200, { status: 'up' }));
  await expect(ping('https://arcana-sense.com')).resolves.toBe(false);
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  await expect(ping('http://192.168.0.95:3000')).resolves.toBe(false);
  expect(basicFor('https://arcana-sense.com')).toBeUndefined();
});

it('gives up on a silent stand after ten seconds', async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementation((_url, options) => new Promise((_, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  const result = ping('http://192.168.0.95:3000');
  jest.advanceTimersByTime(PING_TIMEOUT - 1);
  await Promise.resolve();
  jest.advanceTimersByTime(1);
  await expect(result).resolves.toBe(false);
  expect(PING_TIMEOUT).toBe(10_000);
});
