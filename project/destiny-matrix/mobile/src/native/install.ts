import { Platform, TurboModuleRegistry, type TurboModule } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as SecureStore from 'expo-secure-store';

// EAS-Client-ID: the id of this install that every update check carries (admin «Помеченные устройства»); the app's
// visits send the same one, so the admin sees one install in both places
const eas = requireOptionalNativeModule<{ clientID?: unknown }>('EASClient');

export function installId(): string | null {
  const id = eas?.clientID;
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

const DEVICE_ID = /^[0-9A-Za-z-]{8,64}$/;
let device: Promise<string | null> | null = null;

// the phone, not the install: ANDROID_ID survives a reinstall of the app signed with the same key (a RuStore and a
// Google Play build differ); an iPhone keeps its first install's id in the keychain, which outlives the app
export function deviceId(): Promise<string | null> {
  device ??= (Platform.OS === 'android' ? androidId() : keychainId())
    .then(id => id && DEVICE_ID.test(id) ? id : null, () => null);
  return device;
}

async function androidId(): Promise<string | null> {
  // React Native's own module, in every build: no native code to ship
  return TurboModuleRegistry.get<TurboModule & { getAndroidID?: () => string }>('PlatformConstants')?.getAndroidID?.() ?? null;
}

async function keychainId(): Promise<string | null> {
  const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  const kept = await SecureStore.getItemAsync('device-id', options);
  if (kept) return kept;
  const id = installId();
  if (id) await SecureStore.setItemAsync('device-id', id, options);
  return id;
}
