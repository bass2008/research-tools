import { afterEach, expect, it, jest } from '@jest/globals';

const store: Record<string, string> = {};
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (key: string) => store[key] ?? null,
  setItemAsync: async (key: string, value: string) => { store[key] = value; },
}));
jest.mock('expo-modules-core', () => ({ requireOptionalNativeModule: () => ({ clientID: 'a83e3d46-0433-4965-a4e4-5d1b7c2f9e10' }) }));

function load(os: 'android' | 'ios', androidId?: string) {
  const rn = jest.requireActual<typeof import('react-native')>('react-native');
  jest.replaceProperty(rn.Platform, 'OS', os);
  jest.spyOn(rn.TurboModuleRegistry, 'get').mockReturnValue(androidId === undefined ? null : { getAndroidID: () => androidId } as never);
  let module!: typeof import('../install');
  jest.isolateModules(() => { module = jest.requireActual<typeof import('../install')>('../install'); });
  return module;
}

afterEach(() => { jest.restoreAllMocks(); for (const key of Object.keys(store)) delete store[key]; });

it('names an Android phone by its ANDROID_ID', async () => {
  expect(await load('android', '0a1b2c3d4e5f6071').deviceId()).toBe('0a1b2c3d4e5f6071');
});

it('sends no id the server would refuse', async () => {
  expect(await load('android', '<script>').deviceId()).toBeNull();
  expect(await load('android').deviceId()).toBeNull();
});

it('keeps an iPhone id in the keychain: a reinstall finds the first install there', async () => {
  expect(await load('ios').deviceId()).toBe('a83e3d46-0433-4965-a4e4-5d1b7c2f9e10');
  store['device-id'] = 'b83e3d46-0433-4965-a4e4-5d1b7c2f9e10';
  expect(await load('ios').deviceId()).toBe('b83e3d46-0433-4965-a4e4-5d1b7c2f9e10');
});
