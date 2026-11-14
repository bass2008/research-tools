import { expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react-native';
import { computePair } from '@/lib/pair/engine';
import { PairSum, PairSumTable } from '../PairReading';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', session: null, t: (ru: string) => ru }) }));

const dates = { a: '1987-06-14', b: '1999-05-27' };
const result = computePair(dates.a, dates.b, 'ru');

it('shows both personal maps added into the couple', async () => {
  await render(<PairSum a={result.a} b={result.b} dates={dates} />);
  const sum = screen.getByTestId('pair-sum');
  expect(within(sum).getByText('Партнёр 1')).toBeTruthy();
  expect(within(sum).getByText('Партнёр 2')).toBeTruthy();
  expect(within(sum).getByText('14 июня 1987')).toBeTruthy();
});

it('writes each key point as a sum and folds values above 22', async () => {
  await render(<PairSumTable a={result.a} b={result.b} p={result.p} />);
  const table = screen.getByTestId('pair-sum-table');
  for (const key of ['E', 'A', 'B', 'D', 'N', 'M'] as const) {
    const raw = result.a[key] + result.b[key];
    expect(within(table).getAllByText(`${result.a[key]} + ${result.b[key]} = ${raw}${raw > 22 ? ` → ${result.p[key]}` : ''}`).length).toBeGreaterThan(0);
  }
});
