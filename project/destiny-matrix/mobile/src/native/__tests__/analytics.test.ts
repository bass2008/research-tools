import { beforeEach, expect, it, jest } from '@jest/globals';
import type AppMetricaType from '@appmetrica/react-native-analytics';

const mockConfig = { appmetricaKey: '6bdae07e-831c-4c0c-badc-99edd4c38462', local: true, channel: 'test', store: 'google' };
jest.mock('../config', () => ({ get config() { return mockConfig; } }));
jest.mock('../updates', () => ({ versionLabel: () => '0.1.4' }));
let mockStored: unknown = null;
jest.mock('../cache', () => ({ readDeviceData: async () => mockStored, writeDeviceData: async (_key: string, value: unknown) => { mockStored = value; } }));

let analytics: typeof import('../analytics');
let AppMetrica: jest.Mocked<typeof AppMetricaType>;
const load = () => {
  AppMetrica = jest.requireMock<{ default: jest.Mocked<typeof AppMetricaType> }>('@appmetrica/react-native-analytics').default;
  analytics = jest.requireActual<typeof import('../analytics')>('../analytics');
};
beforeEach(() => {
  jest.resetModules(); jest.clearAllMocks(); mockStored = null; mockConfig.appmetricaKey = '6bdae07e-831c-4c0c-badc-99edd4c38462';
  load();
});

it('events before activation wait for it; the start names the build, the store and the channel, without crashes or ad ids', () => {
  analytics.track('link_opened', { kind: 'web', screen: '/report' });
  expect(AppMetrica.reportEvent).not.toHaveBeenCalled();
  analytics.startAnalytics();
  expect(AppMetrica.activate).toHaveBeenCalledWith(expect.objectContaining({ apiKey: mockConfig.appmetricaKey, appVersion: '0.1.4',
    crashReporting: false, nativeCrashReporting: false, locationTracking: false, advIdentifiersTracking: false,
    appEnvironment: { store: 'local', channel: 'test' } }));
  expect(AppMetrica.reportEvent).toHaveBeenCalledWith('link_opened', { kind: 'web', screen: '/report' });
  analytics.track('screen', { path: '/buy' });
  expect(AppMetrica.reportEvent).toHaveBeenLastCalledWith('screen', { path: '/buy' });
});

it('a build without the key sends nothing', () => {
  mockConfig.appmetricaKey = '';
  analytics.startAnalytics(); analytics.track('screen', { path: '/' });
  expect(AppMetrica.activate).not.toHaveBeenCalled();
  expect(AppMetrica.reportEvent).not.toHaveBeenCalled();
});

it('an order counts once: its outcome and its income in roubles, however often the result screen opens', async () => {
  analytics.startAnalytics();
  const revenue = { kopecks: 39000, currency: 'RUB', product: 'single' };
  await analytics.trackPayment('arcana-12-0123abcd', 'paid', 'personal', revenue);
  await analytics.trackPayment('arcana-12-0123abcd', 'paid', 'personal', revenue);
  expect(AppMetrica.reportEvent).toHaveBeenCalledTimes(1);
  expect(AppMetrica.reportEvent).toHaveBeenCalledWith('payment_result', { state: 'paid', kind: 'personal' });
  expect(AppMetrica.reportRevenue).toHaveBeenCalledTimes(1);
  expect(AppMetrica.reportRevenue).toHaveBeenCalledWith({ price: 390, currency: 'RUB', productID: 'single', quantity: 1 });
  await analytics.trackPayment('arcana-13-0123abcd', 'rejected', 'personal', revenue);
  expect(AppMetrica.reportRevenue).toHaveBeenCalledTimes(1);
});

it('screens are named without the ids of readings and orders', () => {
  expect(analytics.screenName('/reading/42')).toBe('/reading/:id');
  expect(analytics.screenName('/individual-reading/5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f')).toBe('/individual-reading/:id');
  expect(analytics.screenName('/')).toBe('/');
});

it('the device id comes from the startup parameters, or nothing after the wait', async () => {
  AppMetrica.requestStartupParams.mockImplementationOnce(listener => listener({ deviceId: '1234567890' } as never));
  await expect(analytics.analyticsDeviceId()).resolves.toBe('1234567890');
  jest.resetModules();
  load();
  await expect(analytics.analyticsDeviceId(10)).resolves.toBeNull();
});

it('an account counts one sign-up however many screens see it open; later sign-ins still count', () => {
  analytics.startAnalytics();
  const opened = { token: 't', user: { id: 7, email: 'a@b.ru' }, created: true };
  analytics.trackAuth('email', opened);
  // the waiting form gets the same account once the letter opened it in the app
  analytics.trackAuth('email', { token: 't', user: { id: 7, email: 'a@b.ru' } }, true);
  analytics.trackAuth('vk', { token: 't', user: { id: 7, email: 'a@b.ru' } });
  analytics.trackAuth('vk', { token: 't', user: { id: 8, email: 'c@d.ru' } });
  expect(AppMetrica.reportEvent.mock.calls).toEqual([['sign_up', { method: 'email' }], ['sign_in', { method: 'vk' }], ['sign_in', { method: 'vk' }]]);
});
