import { beforeEach, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { NyBuyBadge, NyGarland, NyHat } from '../NewYear';

let mockFlags = { design: true, sale: true };
let mockDiscount: number | null = 36;
jest.mock('../../state/NewYear', () => ({ useNewYear: () => mockFlags }));
jest.mock('../../state/Billing', () => ({ useBilling: () => ({ discount: mockDiscount }) }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru }) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 412, height: 900 }) }));

beforeEach(() => { mockFlags = { design: true, sale: true }; mockDiscount = 36; });

it('hangs the garland as whole 204×34 tiles across the screen, never the bitmap repeated under itself', async () => {
  await render(<NyGarland />);
  const tiles = screen.getByTestId('ny-garland').props.children as unknown[];
  expect(tiles).toHaveLength(3);
});

it('puts the hat on the logo in the logo\'s own units, as the site does', async () => {
  await render(<NyHat size={34} />);
  const style = screen.getByTestId('ny-hat').props.style as Record<string, number>;
  expect(style.width).toBeCloseTo(70 * 34 / 52);
  expect(style.left).toBeCloseTo(-8 * 34 / 52);
});

it('shows the discount over «Купить» only while the sale is on and the price is T-Bank\'s', async () => {
  await render(<NyBuyBadge />);
  expect(screen.getByText('−36%')).toBeTruthy();
  mockDiscount = null;
  await render(<NyBuyBadge />);
  expect(screen.queryByTestId('ny-buy-badge')).toBeNull();
});

it('draws nothing of it when the design and the sale are off', async () => {
  mockFlags = { design: false, sale: false };
  await render(<><NyGarland /><NyHat size={34} /><NyBuyBadge /></>);
  expect(screen.queryByTestId('ny-garland')).toBeNull();
  expect(screen.queryByTestId('ny-hat')).toBeNull();
  expect(screen.queryByTestId('ny-buy-badge')).toBeNull();
});
