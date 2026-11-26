import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Payment from '../../app/payment';

let mockParams: Record<string, string>;
const mockApi = jest.fn<(path: string, guard: unknown, options?: unknown) => Promise<unknown>>();
const mockInvalidate = jest.fn();
const mockReplace = jest.fn(), mockBack = jest.fn(), mockNavigate = jest.fn(async (_href: string) => {});
const mockTrackPayment = jest.fn(async (..._args: unknown[]) => {});
let mockSession: unknown = { token: 't', user: { id: 7, email: 'buyer@example.com' } };
let mockLocale: 'ru' | 'en' = 'ru';
jest.mock('expo-router', () => ({
  router: { replace: (...a: unknown[]) => mockReplace(...a), back: () => mockBack(), push: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ api: mockApi, t: (ru: string, en: string) => mockLocale === 'ru' ? ru : en, locale: mockLocale,
  session: mockSession, invalidateAccess: mockInvalidate }) }));
jest.mock('../AppLink', () => {
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const React = jest.requireActual<typeof import('react')>('react');
  return { AppLink: ({ href, label }: { href: string; label: string }) =>
    React.createElement(Pressable, { accessibilityRole: 'link', onPress: () => mockNavigate(href) }, React.createElement(Text, null, label)) };
});
jest.mock('../../native/analytics', () => ({ trackPayment: (...a: unknown[]) => mockTrackPayment(...a) }));

const ORDER = 'arcana-12-0123abcd';
const sync = (fields: Record<string, unknown>) => ({ ok: true, state: 'new', paid: false, reading_id: null, product: null,
  subscription: false, individual: false, until: null, amount: 39000, currency: 'RUB', tariff: 'single', waiting: null, ...fields });
const answer = (...replies: unknown[]) => {
  let n = 0;
  mockApi.mockImplementation(async (path: string) => {
    if (path !== '/payments/sync') throw new Error(`unexpected ${path}`);
    const reply = replies[Math.min(n++, replies.length - 1)];
    if (reply instanceof Error) throw reply;
    return reply;
  });
};
const syncCalls = () => mockApi.mock.calls.filter(([path]) => path === '/payments/sync').length;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { order: ORDER, outcome: 'done' };
  mockLocale = 'ru';
  mockSession = { token: 't', user: { id: 7, email: 'buyer@example.com' } };
});
afterEach(() => { jest.useRealTimers(); });

describe('a paid order opens what was bought', () => {
  it('a reading of one date: «Разбор открыт» and its matrix; access is refreshed and the income counted once', async () => {
    answer(sync({ state: 'paid', paid: true, reading_id: 41, product: 'personal' }));
    await render(<Payment />);
    expect(await screen.findByText('Разбор открыт')).toBeTruthy();
    expect(screen.getByText('Оплата прошла')).toBeTruthy();
    expect(screen.getByText('Доступ без ограничения срока')).toBeTruthy();
    expect(mockApi).toHaveBeenCalledWith('/payments/sync', expect.any(Function), { method: 'POST', body: { order_id: ORDER } });
    expect(mockInvalidate).toHaveBeenCalled();
    await waitFor(() => expect(mockTrackPayment).toHaveBeenCalledWith(ORDER, 'paid', 'personal', { kopecks: 39000, currency: 'RUB', product: 'single' }));
    await fireEvent.press(screen.getByText('Открыть разбор'));
    expect(mockReplace).toHaveBeenCalledWith('/report?id=41');
  });

  it('a couple reading opens the couple', async () => {
    answer(sync({ state: 'paid', paid: true, reading_id: 52, product: 'pair', tariff: 'pair' }));
    await render(<Payment />);
    expect(await screen.findByText('Разбор пары открыт')).toBeTruthy();
    await fireEvent.press(screen.getByText('Открыть разбор'));
    expect(mockReplace).toHaveBeenCalledWith('/reading/52');
  });

  it('a subscription names the day it ends and leads to the readings', async () => {
    answer(sync({ state: 'paid', paid: true, subscription: true, until: '2027-02-22T12:00:00Z', amount: 59000, tariff: 'month' }));
    await render(<Payment />);
    expect(await screen.findByText('Подписка активна')).toBeTruthy();
    expect(screen.getByText(/Доступ до 22 февраля 2027/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Мои разборы'));
    expect(mockReplace).toHaveBeenCalledWith('/account');
  });

  it('an individual order is taken into work and stays in the cabinet', async () => {
    answer(sync({ state: 'paid', paid: true, individual: true, amount: 199000, tariff: 'individual' }));
    await render(<Payment />);
    expect(await screen.findByText('Заказ принят')).toBeTruthy();
    expect(screen.getByText('Заказ виден в кабинете')).toBeTruthy();
    expect(screen.getByText('Разбор остаётся у вас навсегда')).toBeTruthy();
    await waitFor(() => expect(mockTrackPayment).toHaveBeenCalledWith(ORDER, 'paid', 'individual', expect.objectContaining({ kopecks: 199000 })));
  });
});

describe('an unpaid order', () => {
  it('the bank declined: «Оплата не прошла», nothing charged, «Попробовать снова» goes back to the form', async () => {
    answer(sync({ state: 'failed' }));
    await render(<Payment />);
    expect(await screen.findByText('Оплата не прошла')).toBeTruthy();
    expect(screen.getByText(/Деньги не списаны/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Попробовать снова'));
    expect(mockBack).toHaveBeenCalled();
    expect(mockInvalidate).not.toHaveBeenCalled();
  });

  it('an abandoned attempt reads as failed too', async () => {
    answer(sync({ state: 'abandoned' }));
    await render(<Payment />);
    expect(await screen.findByText('Оплата не прошла')).toBeTruthy();
  });

  it('the bank form closed with nothing paid: «not completed», back to the payment, and no «no need to pay again»', async () => {
    answer(sync({ state: 'new', waiting: 'buyer' }));
    await render(<Payment />);
    expect(await screen.findByText('Оплата не завершена')).toBeTruthy();
    expect(screen.queryByText(/Повторно платить не нужно/)).toBeNull();
    expect(screen.getByText(/деньги не списаны/)).toBeTruthy();
    expect(syncCalls()).toBe(1);
    await fireEvent.press(screen.getByTestId('payment-back'));
    expect(mockBack).toHaveBeenCalled();
    await waitFor(() => expect(mockTrackPayment).toHaveBeenCalledWith(ORDER, 'new', 'personal', expect.anything()));
  });

  it('«check again» after a closed form finds the payment made meanwhile', async () => {
    answer(sync({ state: 'new', waiting: 'buyer' }), sync({ state: 'paid', paid: true, reading_id: 41, product: 'personal' }));
    await render(<Payment />);
    await fireEvent.press(await screen.findByText('Проверить ещё раз'));
    expect(await screen.findByText('Разбор открыт')).toBeTruthy();
  });

  it('a payment the bank is still processing is checked every 3 s and opens once confirmed; «no need to pay again» meanwhile', async () => {
    jest.useFakeTimers();
    answer(sync({ state: 'new', waiting: 'bank' }), sync({ state: 'new', waiting: 'bank' }), sync({ state: 'paid', paid: true, reading_id: 41, product: 'personal' }));
    await render(<Payment />);
    expect(screen.getByText('Проверяем оплату')).toBeTruthy();
    expect(screen.getByText(/Повторно платить не нужно/)).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(3000); });
    await act(async () => { await jest.advanceTimersByTimeAsync(3000); });
    expect(screen.getByText('Разбор открыт')).toBeTruthy();
    expect(syncCalls()).toBe(3);
  });

  it('a bank that stays silent for a minute: «not confirmed yet», a manual check and the cabinet, no endless polling', async () => {
    jest.useFakeTimers();
    answer(sync({ state: 'new', waiting: 'bank' }));
    await render(<Payment />);
    for (let i = 0; i < 25; i++) await act(async () => { await jest.advanceTimersByTimeAsync(3000); });
    expect(screen.getByText('Банк ещё не подтвердил оплату')).toBeTruthy();
    expect(screen.getByText('Проверить ещё раз')).toBeTruthy();
    expect(screen.getByText('Перейти в кабинет')).toBeTruthy();
    expect(syncCalls()).toBe(21);
  });

  it('an older server without «waiting» keeps checking as before', async () => {
    jest.useFakeTimers();
    const { waiting: _drop, ...old } = sync({ state: 'new' });
    answer(old, sync({ state: 'paid', paid: true, reading_id: 41, product: 'personal' }));
    await render(<Payment />);
    await act(async () => { await jest.advanceTimersByTimeAsync(3000); });
    expect(screen.getByText('Разбор открыт')).toBeTruthy();
  });

  it('a refunded order says so', async () => {
    answer(sync({ state: 'refunded' }));
    await render(<Payment />);
    expect(await screen.findByText('Платёж возвращён')).toBeTruthy();
  });

  it('a failed check offers to repeat it and does not ask to pay again', async () => {
    answer(new Error('Нет связи'), sync({ state: 'paid', paid: true, reading_id: 41, product: 'personal' }));
    await render(<Payment />);
    expect(await screen.findByText('Не удалось проверить оплату')).toBeTruthy();
    expect(screen.getByText(/повторно платить не нужно/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Проверить ещё раз'));
    expect(await screen.findByText('Разбор открыт')).toBeTruthy();
  });
});

describe('a closed bank tab returns no order: the account’s latest attempt is the one', () => {
  const payments = (items: unknown[]) => mockApi.mockImplementation(async (path: string) => {
    if (path === '/payments') return { items };
    if (path === '/payments/sync') return sync({ state: 'new', waiting: 'buyer' });
    throw new Error(`unexpected ${path}`);
  });

  it('a fresh attempt is checked', async () => {
    mockParams = { latest: '1' };
    payments([{ order_id: 'arcana-13-feedface', created_at: new Date().toISOString(), provider: 'tbank' }]);
    await render(<Payment />);
    expect(await screen.findByText('Оплата не завершена')).toBeTruthy();
    expect(mockApi).toHaveBeenCalledWith('/payments/sync', expect.any(Function), { method: 'POST', body: { order_id: 'arcana-13-feedface' } });
  });

  it.each([
    ['an attempt older than an hour', [{ order_id: 'arcana-13-feedface', created_at: new Date(Date.now() - 2 * 3600_000).toISOString(), provider: 'tbank' }]],
    ['a Google Play purchase', [{ order_id: 'GPA.1', created_at: new Date().toISOString(), provider: 'google_play' }]],
    ['no attempts at all', []],
  ])('%s: «Оплата не завершена», nothing charged, back to the options', async (_name, items) => {
    mockParams = { latest: '1' };
    payments(items);
    await render(<Payment />);
    expect(await screen.findByText('Оплата не завершена')).toBeTruthy();
    expect(screen.getByText(/Деньги не списаны/)).toBeTruthy();
    expect(syncCalls()).toBe(0);
    await fireEvent.press(screen.getByText('Вернуться'));
    expect(mockBack).toHaveBeenCalled();
  });
});

describe('in English', () => {
  beforeEach(() => { mockLocale = 'en'; });

  it('a paid reading', async () => {
    answer(sync({ state: 'paid', paid: true, reading_id: 41, product: 'personal' }));
    await render(<Payment />);
    expect(await screen.findByText('Your reading is unlocked')).toBeTruthy();
    expect(screen.getByText('Payment complete')).toBeTruthy();
    expect(screen.getByText('The receipt is in your email')).toBeTruthy();
    expect(screen.getByText('Open reading')).toBeTruthy();
  });

  it('a subscription with its end date', async () => {
    answer(sync({ state: 'paid', paid: true, subscription: true, until: '2027-02-22T12:00:00Z', tariff: 'month' }));
    await render(<Payment />);
    expect(await screen.findByText('Your subscription is active')).toBeTruthy();
    expect(screen.getByText(/Access until 22 February 2027/)).toBeTruthy();
  });

  it('a bank form closed with nothing paid', async () => {
    answer(sync({ state: 'new', waiting: 'buyer' }));
    await render(<Payment />);
    expect(await screen.findByText('Payment not completed')).toBeTruthy();
    expect(screen.getByText('Back to payment')).toBeTruthy();
    expect(screen.queryByText(/no need to pay again/)).toBeNull();
  });

  it('a declined card', async () => {
    answer(sync({ state: 'failed' }));
    await render(<Payment />);
    expect(await screen.findByText('Payment failed')).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
  });
});

it('the bank sent the buyer to «fail», yet the server knows the order is paid: the server is right', async () => {
  mockParams = { order: ORDER, outcome: 'fail' };
  answer(sync({ state: 'paid', paid: true, reading_id: 41, product: 'personal' }));
  await render(<Payment />);
  expect(await screen.findByText('Разбор открыт')).toBeTruthy();
});

it('a signed-out app checks nothing until the session is back', async () => {
  mockSession = null;
  answer(sync({ state: 'paid', paid: true }));
  await render(<Payment />);
  expect(syncCalls()).toBe(0);
});
