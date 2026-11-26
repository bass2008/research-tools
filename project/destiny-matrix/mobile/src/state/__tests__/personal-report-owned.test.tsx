import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { savedReportRemote, usePersonalReport } from '../usePersonalReport';
import { ApiError } from '../../native/http';

const mockPaths: (string | null)[] = [];
let mockReadings: unknown[] = [];
let mockSession: unknown = { token: 't', user: { id: 7, email: 'buyer@example.com' } };
jest.mock('../useRemote', () => ({ useRemote: (path: string | null) => {
  mockPaths.push(path);
  return { data: path === '/readings' ? { items: mockReadings } : undefined, loading: false, error: '', reload: () => {} };
} }));
let mockUnlimited = false;
jest.mock('../useProductAccess', () => ({ useProductAccess: () => ({ unlimited: mockUnlimited, until: mockUnlimited ? '2027-02-22T00:00:00Z' : null }) }));
jest.mock('../AppState', () => ({ useApp: () => ({ locale: 'ru', session: mockSession, invalidateAccess: jest.fn(), api: jest.fn(), base: 'http://x', t: (ru: string) => ru }) }));

const row = (fields: Record<string, unknown>) => ({ id: 93, product: 'personal', inputs: { birth: '1965-07-30', sex: 'm' }, birth: '1965-07-30', sex: 'm',
  title: null, created_at: '2026-11-25T00:00:00Z', unlocked: true, access_until: null, ...fields });
let result: ReturnType<typeof usePersonalReport>;
const keep = (value: ReturnType<typeof usePersonalReport>) => { result = value; };
function Probe({ params }: { params: Parameters<typeof usePersonalReport>[0] }) { keep(usePersonalReport(params)); return null; }
const asked = () => mockPaths.filter(Boolean);

beforeEach(() => { mockPaths.length = 0; mockReadings = []; mockUnlimited = false; mockSession = { token: 't', user: { id: 7, email: 'buyer@example.com' } }; });

it('a bought date entered again opens the saved reading, not the free preview with an offer to buy', async () => {
  mockReadings = [row({})];
  await render(<Probe params={{ birth: '1965-07-30', sex: 'm' }} />);
  expect(result.id).toBe('93');
  expect(asked()).toContain('/mobile/report/93');
  expect(asked().some(p => p!.startsWith('/sections?'))).toBe(false);
});

it.each([
  ['a saved date that is not bought', [row({ unlocked: false })]],
  ['the same date of the other sex', [row({ sex: 'f', inputs: { birth: '1965-07-30', sex: 'f' } })]],
  ['a couple of the same date', [row({ product: 'pair' })]],
  ['an expired subscription reading', [row({ access_until: '2020-01-01T00:00:00Z' })]],
  ['nothing saved', []],
])('%s stays the date itself, with its free preview', async (_name, items) => {
  mockReadings = items;
  await render(<Probe params={{ birth: '1965-07-30', sex: 'm' }} />);
  expect(result.id).toBeUndefined();
  expect(asked()).toContain('/sections?preview=free&slug=3-7-21');
});

it('a guest does not ask for the account’s readings; a reading by its number does not either', async () => {
  mockSession = null;
  await render(<Probe params={{ birth: '1965-07-30', sex: 'm' }} />);
  expect(asked()).not.toContain('/readings');
  mockPaths.length = 0; mockSession = { token: 't', user: { id: 7, email: 'buyer@example.com' } };
  await render(<Probe params={{ id: '93' }} />);
  expect(asked()).not.toContain('/readings');
  expect(asked()).toContain('/mobile/report/93');
});

it('a subscriber reads any date whole: the full sections, not the free preview', async () => {
  mockUnlimited = true;
  await render(<Probe params={{ birth: '1988-11-03', sex: 'm' }} />);
  expect(asked().filter(p => p!.startsWith('/sections?'))).toEqual([expect.stringMatching(/^\/sections\?slug=/)]);
});

describe('a saved reading opened by its number', () => {
  const app = (api: (path: string) => Promise<unknown>) => ({ locale: 'ru', session: { token: 't', user: { id: 7, email: 'b@example.com' } },
    api: (path: string) => api(path), base: 'http://x', t: (ru: string) => ru }) as never;

  it('a bought one brings its full sections', async () => {
    const asked: string[] = [];
    const load = savedReportRemote(app(async path => { asked.push(path); return path.startsWith('/readings/') ? row({}) : { sections: [] }; }), '93').load!;
    await load();
    expect(asked).toEqual(['/readings/93', '/sections?m=93']);
  });

  it('a locked one brings only the free preview of its date', async () => {
    const asked: string[] = [];
    const load = savedReportRemote(app(async path => { asked.push(path); return path.startsWith('/readings/') ? row({ unlocked: false }) : { sections: [] }; }), '93').load!;
    await load();
    expect(asked[1]).toBe('/sections?preview=free&slug=3-7-21');
  });

  it('a couple or another person’s number is «not found», as the site shows nothing of it', async () => {
    const pair = savedReportRemote(app(async () => row({ product: 'pair' })), '93').load!;
    await expect(pair()).rejects.toMatchObject({ status: 404 });
    const foreign = savedReportRemote(app(async () => { throw new ApiError(404, 'Разбор не найден'); }), '1').load!;
    await expect(foreign()).rejects.toMatchObject({ status: 404, message: 'Разбор не найден' });
  });
});
