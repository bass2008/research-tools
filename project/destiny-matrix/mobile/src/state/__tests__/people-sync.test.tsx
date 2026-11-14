import { beforeEach, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';

let mockApp: { session: { user: { id: number }; deletion?: unknown } | null; ready: boolean; api: jest.Mock };
const mockAttach = jest.fn<(link: unknown) => Promise<void>>(async () => {});
jest.mock('../AppState', () => ({ useApp: () => mockApp }));
jest.mock('../../native/people', () => ({
  isPeopleList: () => true,
  people: { attach: (link: unknown) => mockAttach(link), refresh: jest.fn(), getSnapshot: () => ({ account: true }) },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PeopleSync } = require('../PeopleSync') as typeof import('../PeopleSync');

beforeEach(() => { jest.clearAllMocks(); });

it('does not treat a sign-in still being read back as signing out', async () => {
  mockApp = { session: null, ready: false, api: jest.fn() };
  const view = await render(<PeopleSync />);
  expect(mockAttach).not.toHaveBeenCalled();
  mockApp = { session: { user: { id: 7 } }, ready: true, api: jest.fn() };
  await view.rerender(<PeopleSync />);
  expect(mockAttach).toHaveBeenCalledTimes(1);
  expect(mockAttach.mock.calls[0][0]).not.toBeNull();
});

it('drops the account list once the person really signs out', async () => {
  mockApp = { session: null, ready: true, api: jest.fn() };
  await render(<PeopleSync />);
  expect(mockAttach).toHaveBeenCalledWith(null);
});
