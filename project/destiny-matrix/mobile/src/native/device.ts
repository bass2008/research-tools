import { requireOptionalNativeModule } from 'expo';

export type LastExit = { reason: number; timestamp: number; visible: boolean };
const native = requireOptionalNativeModule<{ clearAppData(): boolean; crashProbe(): void; nativeCrashProbe?(): void; lastExit?(): LastExit | null }>('ArcanaDevice');

export const canClearAppData = () => native !== null;

export function clearAppData() {
  if (!native?.clearAppData()) throw new Error('Android refused to clear the app data');
}

export function crashProbe() {
  if (!native) throw new Error('No native crash probe in this build');
  native.crashProbe();
}

// null — Android before 11 or a build without the function
export function lastExit(): LastExit | null {
  return native?.lastExit?.() ?? null;
}

export function nativeCrashProbe() {
  if (!native?.nativeCrashProbe) throw new Error('No C++ crash probe in this build');
  native.nativeCrashProbe();
}
