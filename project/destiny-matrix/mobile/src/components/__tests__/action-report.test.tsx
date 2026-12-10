import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Action } from '../ui';
import { LuxButton } from '../lux/LuxButton';
import { ApiError } from '../../native/http';
import { ShownError } from '../../native/report';

const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
const reported = () => mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`);
beforeEach(() => { jest.clearAllMocks(); });

it('a button whose handler failed past the API names itself in Hawk; the text still shows', async () => {
  await render(<Action testID="reading-pdf" title="PDF" onPress={() => { throw new TypeError('undefined is not a function'); }} />);
  await fireEvent.press(screen.getByTestId('reading-pdf'));
  expect(await screen.findByText('undefined is not a function')).toBeTruthy();
  expect(reported()).toEqual(['ArcanaActionFailed reading-pdf | action']);
});

it('the server’s refusal and a failure already reported where it happened are not reported again', async () => {
  await render(<><Action testID="a" title="A" onPress={() => { throw new ApiError(409, 'Уже открыт'); }} />
    <Action testID="b" title="B" onPress={() => { throw new ShownError('Не удалось скачать PDF. Повторите.'); }} /></>);
  await fireEvent.press(screen.getByTestId('a'));
  await fireEvent.press(screen.getByTestId('b'));
  expect(await screen.findByText('Не удалось скачать PDF. Повторите.')).toBeTruthy();
  expect(reported()).toEqual([]);
});

it('the gold button follows the same rule as Action', async () => {
  await render(<LuxButton testID="calculate" title="Рассчитать" onPress={() => { throw new Error('android.security.KeyStoreException'); }} />);
  await fireEvent.press(screen.getByTestId('calculate'));
  expect(await screen.findByText('android.security.KeyStoreException')).toBeTruthy();
  expect(reported()).toEqual(['ArcanaActionFailed calculate | action']);
});
