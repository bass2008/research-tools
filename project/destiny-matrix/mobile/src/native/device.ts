import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{ clearAppData(): boolean; crashProbe(): void }>('ArcanaDevice');

export const canClearAppData = () => native !== null;

export function clearAppData() {
  if (!native?.clearAppData()) throw new Error('Android refused to clear the app data');
}

export function crashProbe() {
  if (!native) throw new Error('No native crash probe in this build');
  native.crashProbe();
}
