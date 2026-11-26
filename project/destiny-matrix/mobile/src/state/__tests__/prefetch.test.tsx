import { expect, it, jest } from '@jest/globals';
import { render, waitFor } from '@testing-library/react-native';
import { Prefetch } from '../Prefetch';

const uuid = 'a99f5d8d-a221-4864-8872-2445465a9977';
const answers: Record<string, unknown> = {
  '/readings': { items: [{ id: 3, product: 'personal' }, { id: 18, product: 'pair' }] },
  '/individual-readings?page=1&page_size=100': { items: [{ id: 5, status: 'done', href: `/matrix/individual/${uuid}` }, { id: 6, status: 'queued', href: '/x' }] },
  '/readings/18': { id: 18, unlocked: true, access_until: null },
};
const mockWarm = jest.fn(async (_app: unknown, path: string) => answers[path] ?? {});
jest.mock('../useRemote', () => ({ warm: (...args: [unknown, string]) => mockWarm(...args) }));
jest.mock('../AppState', () => ({ useApp: () => ({ ready: true, base: 'b', locale: 'ru', session: { user: { id: 1 } }, api: jest.fn(), t: (ru: string) => ru }) }));
jest.mock('../../components/PairReading', () => ({ isUnits: () => true }));

it('fetches the cabinet and every saved reading under the screens\' own addresses at start', async () => {
  await render(<Prefetch />);
  await waitFor(() => expect(mockWarm.mock.calls.map(call => call[1])).toEqual(expect.arrayContaining([
    '/readings', '/individual-readings?page=1&page_size=100', '/auth/me', '/mobile/report/3', '/readings/18', '/pair/reading-units?id=18',
    `/individual-readings/public/${uuid}/open`,
  ])));
  expect(mockWarm.mock.calls.map(call => call[1])).not.toContain('/individual-readings/public/x/open');
});
