import { beforeEach, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { UpdatesWatcher } from '../UpdatesWatcher';

const mockUpdates: { checkError?: Error; downloadError?: Error } = {};
jest.mock('expo-updates', () => ({
  isEnabled: false, isEmergencyLaunch: false,
  useUpdates: () => ({ isUpdatePending: false, downloadedUpdate: undefined, ...mockUpdates }),
  setExtraParamAsync: jest.fn(async () => undefined),
}));
jest.mock('../AppState', () => ({ useApp: () => ({ t: (ru: string) => ru, session: null }) }));
const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
jest.mock('../../native/install', () => ({ deviceId: async () => null }));

beforeEach(() => { jest.clearAllMocks(); delete mockUpdates.checkError; delete mockUpdates.downloadError; });

it('the launch’s own update check and download failures reach Hawk; a lost connection does not', async () => {
  mockUpdates.checkError = new Error('Manifest signature is invalid');
  mockUpdates.downloadError = new Error('network request failed');
  await render(<UpdatesWatcher />);
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaUpdateCheckFailed error | update_check']);
});
