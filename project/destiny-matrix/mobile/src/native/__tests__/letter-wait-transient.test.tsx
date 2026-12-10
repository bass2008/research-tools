import { expect, it, jest } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import { useLetterWait } from '../../native/useLetterWait';
import { ApiError } from '../../native/http';

const mockApi = jest.fn<(...a: unknown[]) => Promise<unknown>>();
jest.mock('../../state/AppState', () => ({ useApp: () => ({ api: mockApi }) }));
jest.mock('../errors', () => ({ reportError: jest.fn() }));
const session = { token: 't', user: { id: 1, email: 'a@b.ru' } };

it('a busy server (429) does not stop the wait: the letter opened later still signs the app in', async () => {
  jest.useFakeTimers();
  const signed = jest.fn<(s: unknown) => Promise<void>>().mockResolvedValue();
  mockApi.mockResolvedValueOnce({ waiting: true }).mockRejectedValueOnce(new ApiError(429, 'Слишком много запросов.')).mockResolvedValue(session);
  function Probe() { useLetterWait('wait-key', signed as never); return null; }
  await render(<Probe />);
  for (let i = 0; i < 6; i++) await act(async () => { jest.advanceTimersByTime(3000); });
  expect(signed).toHaveBeenCalledWith(session);
  jest.useRealTimers();
});

it('a refused wait (the key is spent) stops and tells Hawk', async () => {
  jest.useFakeTimers();
  const mockReport = jest.requireMock<{ reportError: jest.Mock }>('../errors').reportError;
  mockApi.mockReset();
  mockApi.mockRejectedValue(new ApiError(410, 'Ссылка устарела.'));
  function Probe() { useLetterWait('wait-key', jest.fn<(s: unknown) => Promise<void>>() as never); return null; }
  await render(<Probe />);
  for (let i = 0; i < 4; i++) await act(async () => { jest.advanceTimersByTime(3000); });
  expect(mockApi).toHaveBeenCalledTimes(1);
  expect((mockReport.mock.calls.at(-1)?.[0] as Error).message).toBe('ArcanaLetterWaitStopped status_410');
  jest.useRealTimers();
});


it('the session taken but not kept on the phone ends the wait with its own name, not a spent key', async () => {
  jest.useFakeTimers();
  const mockReport = jest.requireMock<{ reportError: jest.Mock }>('../errors').reportError;
  mockReport.mockClear();
  mockApi.mockReset();
  mockApi.mockResolvedValue(session);
  const failing = jest.fn<(s: unknown) => Promise<void>>().mockRejectedValue(new Error('Secure storage unavailable'));
  function Probe() { useLetterWait('wait-key', failing as never); return null; }
  await render(<Probe />);
  for (let i = 0; i < 4; i++) await act(async () => { jest.advanceTimersByTime(3000); });
  expect(mockApi).toHaveBeenCalledTimes(1);
  expect(mockReport.mock.calls.map(([e]) => (e as Error).message)).toEqual(['ArcanaLetterWaitSignInFailed device']);
  jest.useRealTimers();
});

it('a storage failure already reported where it happened is not reported again by the wait', async () => {
  jest.useFakeTimers();
  const mockReport = jest.requireMock<{ reportError: jest.Mock }>('../errors').reportError;
  mockReport.mockClear();
  mockApi.mockReset();
  mockApi.mockResolvedValue(session);
  const { ShownError } = jest.requireActual<typeof import('../report')>('../report');
  const failing = jest.fn<(s: unknown) => Promise<void>>().mockRejectedValue(new ShownError('Не удалось сохранить вход на телефоне.'));
  function Probe() { useLetterWait('wait-key', failing as never); return null; }
  await render(<Probe />);
  for (let i = 0; i < 3; i++) await act(async () => { jest.advanceTimersByTime(3000); });
  expect(mockReport).not.toHaveBeenCalled();
  jest.useRealTimers();
});
