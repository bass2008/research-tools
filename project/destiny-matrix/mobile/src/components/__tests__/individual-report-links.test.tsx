import { expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';
import type { IndividualReading } from '@/lib/individualReading';
import sample from '@/content/individual-examples/personal.json';
import { IndividualReport } from '../IndividualReport';

const hrefs: string[] = [];
jest.mock('expo-router', () => ({ router: { push: jest.fn() },
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]) }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru, session: { user: { id: 1 } }, base: 'https://example.test',
  connection: {}, api: jest.fn() }) }));
jest.mock('../../native/cache', () => ({ cacheGeneration: () => 0, readCache: async () => null, writeCache: async () => {}, privateDir: jest.fn() }));
jest.mock('../../state/useRemote', () => ({ useRemote: () => ({ loading: false, data: undefined, reload: jest.fn() }) }));
jest.mock('../AppLink', () => ({ AppLink: () => null, useNavigate: () => jest.fn() }));
jest.mock('../MatrixMap', () => ({ MatrixMap: () => null }));
jest.mock('../ArcanumCards', () => ({
  ArcanumCards: ({ cards }: { cards: { href?: string }[] }) => { cards.forEach(card => card.href && hrefs.push(card.href)); return null; },
}));

// Decision 46: a card of the personal reading leads to its point's «N аркан в позиции» article, as on the site.
it('leads the cards of the personal reading to the articles of their points', async () => {
  await render(<IndividualReport row={{ ...(sample as unknown as IndividualReading), public_id: '5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f', can_pdf: true }} />);
  // chapters are drawn in steps: wait until all of them are on screen
  await waitFor(() => expect(hrefs).toEqual(expect.arrayContaining([
    '/encyclopedia/position/day/12', '/encyclopedia/position/love_middle/7',
    '/encyclopedia/position/profession/8', '/encyclopedia/arcanum/8',
  ])), { timeout: 15000 });
}, 30000);
