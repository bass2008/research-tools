import { requireOptionalNativeModule } from 'expo-modules-core';

// EAS-Client-ID: the id of this install that every update check carries (admin «Помеченные устройства»); the app's
// visits send the same one, so the admin sees one install in both places
const eas = requireOptionalNativeModule<{ clientID?: unknown }>('EASClient');

export function installId(): string | null {
  const id = eas?.clientID;
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
