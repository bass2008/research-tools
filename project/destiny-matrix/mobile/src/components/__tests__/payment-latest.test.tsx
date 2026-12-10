import { beforeEach, expect, it, jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react-native';
import Payment from '../../app/payment';
import { request } from '../../native/http';

const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
const connection = { base: 'https://arcana-sense.com', locale: 'ru' as const, token: 't' };
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), back: jest.fn(), push: jest.fn() }, useLocalSearchParams: () => ({ latest: '1' }) }));
const mockApp = {
  api: (path: string, guard: never, options?: never) => request(connection, path, guard, options),
  t: (ru: string) => ru, locale: 'ru', session: { token: 't', user: { id: 7, email: 'b@example.com' } }, invalidateAccess: () => {} };
jest.mock('../../state/AppState', () => ({ useApp: () => mockApp }));
jest.mock('../../components/AppLink', () => ({ AppLink: () => null }));
jest.mock('../../native/analytics', () => ({ trackPayment: async () => {} }));

const reported = () => mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`);
let fetchMock: jest.Mock<typeof fetch>;
beforeEach(() => { jest.clearAllMocks(); fetchMock = jest.fn<typeof fetch>(); globalThis.fetch = fetchMock as typeof fetch; });

it('bank tab closed, /payments lost: the error with its buttons, and Hawk hears the screen', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  await render(<Payment />);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  await new Promise(r => setTimeout(r, 300));
  expect(await screen.findByText('Не удалось проверить оплату')).toBeTruthy();
  expect(reported()).toEqual(['ArcanaRequestNetwork get /payments | request_network']);
});

it('bank tab closed, /payments refused with a JSON 4xx: the error, and Hawk hears the status', async () => {
  fetchMock.mockResolvedValue(new Response('{"detail":"Оплата в чужом кабинете недоступна"}', { status: 403 }));
  await render(<Payment />);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  await new Promise(r => setTimeout(r, 300));
  expect(await screen.findByText('Не удалось проверить оплату')).toBeTruthy();
  expect(reported()).toEqual(['ArcanaPaymentLatestFailed status_403 | payment']);
});
