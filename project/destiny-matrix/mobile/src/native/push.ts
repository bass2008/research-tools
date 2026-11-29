import { requireOptionalNativeModule } from 'expo-modules-core';

// modules/arcana-push: the build's one channel — RuStore Push or FCM; '' — a build without pushes (or without the module)
type Native = { provider(): string; project(): string; available(): Promise<boolean>; token(): Promise<string>; deleteToken(): Promise<void>;
  addListener(event: 'onPush', listener: () => void): { remove(): void } };
const native = requireOptionalNativeModule<Native>('ArcanaPush');

export const pushProvider = (): string => native?.provider() ?? '';
export const pushProject = (): string => native?.project() ?? '';
export const pushAvailable = async (): Promise<boolean> => !!native && !!pushProvider() && native.available();
export const pushToken = (): Promise<string> => native ? native.token() : Promise.reject(new Error('No push module'));
export const deletePushToken = (): Promise<void> => native ? native.deleteToken() : Promise.resolve();
// a push came while the app's JS runs: the returned function unsubscribes
export const onPush = (listener: () => void): (() => void) => {
  const subscription = native?.addListener('onPush', listener);
  return () => subscription?.remove();
};
