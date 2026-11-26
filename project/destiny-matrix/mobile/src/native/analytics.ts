import AppMetrica, { StartupParams } from '@appmetrica/react-native-analytics';
import { config } from './config';
import { readDeviceData, writeDeviceData } from './cache';
import { versionLabel } from './updates';

type Attributes = Record<string, string | number | boolean>;

let started = false;
// before activation (a system link is routed before the first render) events wait here
const pending: [string, Attributes | undefined][] = [];
let deviceId: Promise<string | null> | null = null;

export function startAnalytics() {
  if (started || !config.appmetricaKey) return;
  started = true;
  // Hawk keeps the crashes; no advertising id and no location
  AppMetrica.activate({
    apiKey: config.appmetricaKey, appVersion: versionLabel(), logs: config.local,
    crashReporting: false, nativeCrashReporting: false, locationTracking: false, advIdentifiersTracking: false,
    appEnvironment: { store: config.local ? 'local' : config.store, channel: config.channel },
  });
  for (const [name, attributes] of pending.splice(0)) AppMetrica.reportEvent(name, attributes);
}

export function track(name: string, attributes?: Attributes) {
  if (!config.appmetricaKey) return;
  if (!started) { pending.push([name, attributes]); return; }
  AppMetrica.reportEvent(name, attributes);
}

// the admin's «Мобильное» shows it next to the app version (POST /mobile/visit appmetrica_id)
export function analyticsDeviceId(waitMs = 5000): Promise<string | null> {
  if (!config.appmetricaKey) return Promise.resolve(null);
  deviceId ??= new Promise<string | null>(resolve => {
    const timer = setTimeout(() => resolve(null), waitMs);
    AppMetrica.requestStartupParams(params => { clearTimeout(timer); resolve(params?.deviceId ?? null); }, [StartupParams.DEVICE_ID_KEY]);
  }).then(id => { if (!id) deviceId = null; return id; });
  return deviceId;
}

// an order's outcome and its income count once, however often its result screen opens again
export async function trackPayment(order: string, state: string, kind: string, revenue?: { kopecks: number; currency: string; product: string }) {
  if (!config.appmetricaKey) return;
  const isList = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');
  const seen = await readDeviceData('analytics-orders', isList).catch(() => null) ?? [];
  const key = `${order}:${state}`;
  if (seen.includes(key)) return;
  await writeDeviceData('analytics-orders', [...seen, key].slice(-50));
  track('payment_result', { state, kind });
  if (state === 'paid' && started && revenue && revenue.kopecks > 0)
    AppMetrica.reportRevenue({ price: revenue.kopecks / 100, currency: revenue.currency, productID: revenue.product, quantity: 1 });
}

export function screenName(path: string) {
  return path.replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/g, '/:id').replace(/\/\d+(?=\/|$)/g, '/:id') || '/';
}
