import { beforeEach, expect, it, jest } from '@jest/globals';

const disk: Record<string, unknown> = {};
jest.mock('../cache', () => ({
  readDeviceData: jest.fn(async (key: string) => disk[key] ?? null),
  writeDeviceData: jest.fn(async (key: string, value: unknown) => { disk[key] = value; }),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const load = () => require('../people') as typeof import('../people');
const anya = { id: 'p1', name: 'Аня', birth: '1990-07-14' };
const oleg = { id: 'p2', name: 'Олег', birth: '1988-01-02' };

beforeEach(() => { for (const key of Object.keys(disk)) delete disk[key]; jest.resetModules(); });

function account(start: typeof anya[]) {
  let stored = start;
  return {
    link: { get: jest.fn(async () => stored), put: jest.fn(async (list: typeof anya[]) => { stored = list; return list; }) },
    stored: () => stored,
  };
}

it('moves the dates added on this phone into the account on sign-in', async () => {
  disk['arcana.people.v1'] = { version: 1, people: [oleg, { ...anya, id: 'p9' }] };
  const { people } = load();
  const remote = account([anya]);
  await people.attach(remote.link);
  expect(people.getSnapshot()).toMatchObject({ people: [anya, oleg], account: true });
  expect(remote.stored()).toEqual([anya, oleg]);
  expect(disk['arcana.people.v1']).toEqual({ version: 1, people: [] });
});

it('writes edits to the account and keeps a failed write on the phone', async () => {
  const { people } = load();
  const remote = account([anya]);
  await people.attach(remote.link);
  await people.add('Олег', '1988-01-02', 'ru');
  expect(remote.stored().map(p => p.name)).toEqual(['Аня', 'Олег']);
  remote.link.put.mockRejectedValueOnce(new Error('offline'));
  await people.remove('p1', 'ru');
  expect(people.getSnapshot().people.map(p => p.name)).toEqual(['Олег']);
  expect((disk['arcana.people.v1'] as { people: typeof anya[] }).people.map(p => p.name)).toEqual(['Олег']);
});

it('keeps a date added on another device when the phone adds its own', async () => {
  const { people } = load();
  const remote = account([anya]);
  await people.attach(remote.link);
  await remote.link.put([anya, oleg]);
  await people.add('', '1995-05-05', 'ru');
  expect(remote.stored().map(p => p.name)).toEqual(['Аня', 'Олег', 'Близкий 3']);
  expect(people.getSnapshot().people).toHaveLength(3);
});

it('shows only the phone list after sign-out', async () => {
  const { people } = load();
  await people.attach(account([anya]).link);
  await people.attach(null);
  expect(people.getSnapshot()).toMatchObject({ people: [], account: false });
});

it('shows the last account list when the app starts offline, and forgets it on sign-out', async () => {
  const first = load();
  await first.people.attach(account([anya, oleg]).link);
  jest.resetModules();
  const { people } = load();
  const offline = { get: jest.fn(async () => { throw new Error('offline'); }), put: jest.fn(async (list: typeof anya[]) => list) };
  await people.attach(offline);
  expect(people.getSnapshot()).toMatchObject({ people: [anya, oleg], account: false });
  await people.attach(null);
  expect(disk['arcana.people.account.v1']).toEqual({ version: 1, people: [] });
});
