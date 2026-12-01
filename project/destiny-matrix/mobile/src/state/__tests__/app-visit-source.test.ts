import { expect, it, jest } from '@jest/globals';
import { appSource } from '../AppVisit';

const mockConfig = { local: false, store: 'google' };
jest.mock('../../native/config', () => ({ get config() { return mockConfig; } }));
jest.mock('../AppState', () => ({ useApp: () => ({}) }));
jest.mock('../../native/analytics', () => ({ analyticsDeviceId: () => null }));
jest.mock('../../native/install', () => ({ installId: () => null }));
jest.mock('../../native/updates', () => ({ versionLabel: () => '0.0.0' }));

it('a visit names its store; a local build is local whatever the store', () => {
  for (const store of ['google', 'rustore', 'apple']) { mockConfig.store = store; mockConfig.local = false; expect(appSource()).toBe(store); }
  mockConfig.store = 'apple'; mockConfig.local = true;
  expect(appSource()).toBe('local');
});
