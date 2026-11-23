import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { PixelRatio } from 'react-native';
import { ArcanumImage } from '../ArcanumImage';
import { deck, halfDeck, mediumDeck } from '../../native/deck';

jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru }) }));

// docs/mobile-tech.md «Кэш текстур»: the art is never much larger than the card on screen (a 1440p phone, 3.75 px a dp)
it.each([[56, halfDeck], [98, halfDeck], [100, mediumDeck], [156, mediumDeck], [168, deck]] as const)('a card of %i dp takes the art that fits it', async (width, expected) => {
  jest.spyOn(PixelRatio, 'get').mockReturnValue(3.75);
  await render(<ArcanumImage n={7} width={width} decorative />);
  expect(screen.getByTestId('arcanum-art-7').props.source).toBe(expected[7]);
});
