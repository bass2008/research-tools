import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { GoldScheme } from '../GoldScheme';

jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru }) }));
jest.mock('../AppLink', () => ({ useNavigate: () => jest.fn() }));

const values = { A: 4, B: 3, C: 7, D: 22, E: 4, F: 7, G: 15, H: 11, I: 8 };

it('joins every repeat of the chart with an arc, as the site scheme does', async () => {
  await render(<GoldScheme kind="personal" values={values} all label="Ваша матрица" />);
  expect(screen.getByTestId('gold-link-A-E')).toBeTruthy();
  expect(screen.getByTestId('gold-link-C-F')).toBeTruthy();
  expect(screen.queryByTestId(/gold-link-B/)).toBeNull();
});

it('draws on a thumbnail only the links among the discussed points', async () => {
  await render(<GoldScheme kind="personal" values={values} focus={['A', 'E']} mini label="" />);
  expect(screen.getByTestId('gold-link-A-E')).toBeTruthy();
  expect(screen.queryByTestId('gold-link-C-F')).toBeNull();
});
