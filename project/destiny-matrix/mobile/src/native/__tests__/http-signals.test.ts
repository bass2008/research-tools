import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { isRecord, lateText, offlineText, pathTemplate, request } from '../http';

const mockReport = jest.fn();
jest.mock('../errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
const connection = { base: 'https://arcana-sense.com', locale: 'ru' as const, token: 't' };
const originalFetch = globalThis.fetch;
let fetchMock: jest.Mock<typeof fetch>;
const reported = () => mockReport.mock.calls.map(([error, code]) => `${(error as Error).message} | ${code}`);
const hang = (_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) =>
  init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));

beforeEach(() => { jest.clearAllMocks(); fetchMock = jest.fn<typeof fetch>(); globalThis.fetch = fetchMock as typeof fetch; });
afterEach(() => { globalThis.fetch = originalFetch; jest.useRealTimers(); });

it('a server that did not answer in time is told apart from no connection, and Hawk hears of it', async () => {
  fetchMock.mockImplementation(hang);
  await expect(request(connection, '/mobile/billing/restore', isRecord, { method: 'POST', timeout: 20 }))
    .rejects.toMatchObject({ status: 0, message: lateText('ru') });
  expect(reported()).toEqual(['ArcanaRequestTimeout post /mobile/billing/restore | request_timeout']);
});

it('no connection keeps its own text and its own report', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  await expect(request(connection, '/readings/42', isRecord)).rejects.toMatchObject({ status: 0, message: offlineText('ru') });
  expect(reported()).toEqual(['ArcanaRequestNetwork get /readings/:id | request_network']);
});

it('a closed screen that cancels its own request is no failure', async () => {
  fetchMock.mockImplementation(hang);
  const abort = new AbortController();
  const asked = request(connection, '/readings', isRecord, { signal: abort.signal });
  abort.abort();
  await expect(asked).rejects.toMatchObject({ status: 0 });
  expect(reported()).toEqual([]);
});

it('a 5xx and an answer of the wrong shape are reported, a 4xx is the server speaking', async () => {
  fetchMock.mockResolvedValueOnce(new Response('{"detail":"down"}', { status: 502 }));
  await expect(request(connection, '/mobile/billing/verify', isRecord, { method: 'POST' })).rejects.toMatchObject({ status: 502 });
  fetchMock.mockResolvedValueOnce(new Response('[1]', { status: 200 }));
  await expect(request(connection, '/tariffs', isRecord)).rejects.toMatchObject({ status: 502 });
  fetchMock.mockResolvedValueOnce(new Response('{"detail":"no"}', { status: 409 }));
  await expect(request(connection, '/mobile/billing/orders', isRecord, { method: 'POST' })).rejects.toMatchObject({ status: 409 });
  expect(reported()).toEqual(['ArcanaRequestServer post /mobile/billing/verify 502 | request_server', 'ArcanaRequestFormat get /tariffs | request_format']);
});

it('paths in reports carry no birth dates or ids', () => {
  expect(pathTemplate('/sections?preview=free&slug=12-7-8')).toBe('/sections');
  expect(pathTemplate('/matrix/12-07-1988/sections')).toBe('/matrix/:id/sections');
  expect(pathTemplate('/individual/AbCdEfGhIjKlMnOpQrStUvWxYz/pdf')).toBe('/individual/:id/pdf');
});

it('a bare 4xx page (a proxy, a lost route) is reported; a JSON refusal of the API is not', async () => {
  fetchMock.mockResolvedValueOnce(new Response('<html>404</html>', { status: 404 }));
  await expect(request(connection, '/sections?m=7', isRecord)).rejects.toMatchObject({ status: 404 });
  fetchMock.mockResolvedValueOnce(new Response('{"detail":"no"}', { status: 404 }));
  await expect(request(connection, '/sections?m=7', isRecord)).rejects.toMatchObject({ status: 404 });
  expect(reported()).toEqual(['ArcanaRequestFormat get /sections 404 | request_format']);
});
