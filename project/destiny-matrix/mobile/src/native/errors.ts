import { Platform } from 'react-native';
import * as Sentry from '@sentry/react-native';
import type { ErrorEvent } from '@sentry/react-native';
import { config } from './config';
import { readDeviceData, writeDeviceData } from './cache';
import { crashProbe, lastExit, nativeCrashProbe } from './device';
import { releaseName } from './updates';

export function scrub(text: string) {
  return text.replace(/https?:\/\/[^\s)]+/g, url => url.replace(/[?#].*$/, '').replace(/\/[\w.-]{24,}(?=\/|$)/g, '/[id]'))
    .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[\p{L}]{2,}/gu, '[email]')
    .replace(/\b(?:\d{1,2}[.\-/]\d{1,2}[.\-/](?:19|20)\d{2}|(?:19|20)\d{2}-\d{1,2}-\d{1,2})\b/g, '[date]')
    .replace(/\b(?:eyJ[\w.-]+|[A-Za-z0-9_-]{40,})\b/g, '[token]');
}
// our own texts: a fixed name and up to four fixed words (a reason code, a method, a path template, a status);
// a word is a code, a path template without digits or a short number: a date never fits any of them
const OURS = /^Arcana[A-Z][A-Za-z]+(?: (?:[a-z_][a-z0-9_-]{0,59}|\/[a-z_:\/-]{0,59}|-?\d{1,4})){0,4}$/;
const CODE = /^[a-z0-9_.-]{1,40}$/;
/** An allowlist avoids SDK upgrades silently adding request bodies, routes or user context. */
export function cleanEvent(event: ErrorEvent): ErrorEvent {
  return {
    type: event.type,
    event_id: event.event_id, timestamp: event.timestamp, level: event.level, platform: event.platform,
    release: releaseName(), environment: config.local ? 'mobile-local' : 'mobile',
    tags: { app: 'arcana-mobile', ...(typeof event.tags?.code === 'string' && CODE.test(event.tags.code) ? { code: event.tags.code } : {}) },
    exception: { values: event.exception?.values?.map(value => ({ type: ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'AggregateError'].includes(value.type ?? '') ? value.type : 'Error',
      // Arbitrary exception messages may contain names or reading text that regexes cannot identify.
      // our own fixed texts (the delivery probe, update failures) carry no personal data
      value: value.value === 'ArcanaMobileDeliveryProbe' || OURS.test(value.value ?? '') ? value.value : 'Unexpected application error',
      mechanism: value.mechanism && { type: value.mechanism.type, handled: value.mechanism.handled },
      stacktrace: value.stacktrace && { frames: value.stacktrace.frames?.map(frame => ({
        filename: frame.filename && scrub(frame.filename), function: frame.function && scrub(frame.function),
        lineno: frame.lineno, colno: frame.colno, in_app: frame.in_app,
      })) },
    })) },
    contexts: {
      os: event.contexts?.os && { name: event.contexts.os.name, version: event.contexts.os.version },
      device: event.contexts?.device && { model: event.contexts.device.model, manufacturer: event.contexts.device.manufacturer, arch: event.contexts.device.arch },
    },
  };
}
export function startErrorReports() {
  if (!config.errorsDsn) return;
  Sentry.init({
    dsn: config.errorsDsn, release: releaseName(), environment: config.local ? 'mobile-local' : 'mobile',
    // only Android starts the native SDK with its allowlist (plugins/withNativeErrors); on iOS events go by fetch through cleanEvent
    sendDefaultPii: false, enableNative: Platform.OS === 'android', enableNativeCrashHandling: true,
    autoInitializeNativeSdk: false,
    enableAutoSessionTracking: false, enableAutoPerformanceTracing: false, enableAutoBreadcrumbTracking: false,
    enableCaptureFailedRequests: false, enableUserInteractionTracing: false, enableLogs: false,
    maxBreadcrumbs: 0, tracesSampleRate: 0, profilesSampleRate: 0, replaysSessionSampleRate: 0, replaysOnErrorSampleRate: 0,
    beforeBreadcrumb: () => null, beforeSend: cleanEvent,
  });
  void reportLastExit().catch(() => { /* quiet: the reporter itself */ });
}

// Android's ApplicationExitInfo reasons worth a report; Java crashes and ANRs Sentry catches itself
const EXITS: Record<number, string> = { 3: 'LowMemory', 5: 'CrashNative', 7: 'InitFailure', 9: 'ExcessiveResources' };
const LOW_MEMORY = 3;
const isStamp = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// How the previous run ended, sent at the next launch: a crash in native code leaves nothing else, NDK dumps are off
export async function reportLastExit() {
  if (!config.errorsDsn) return;
  const exit = lastExit();
  const seen = await readDeviceData('last-exit', isStamp).catch(() => /* quiet: the reporter itself */ null);
  // a fresh install has no history yet: its first failure must still be news
  if (!exit) { if (seen === null) await writeDeviceData('last-exit', 0); return; }
  if (seen !== null && exit.timestamp <= seen) return;
  await writeDeviceData('last-exit', exit.timestamp);
  // the first look only learns where the history stands: what is older belongs to builds before this report
  if (seen === null) return;
  const name = EXITS[exit.reason];
  // Android ends apps in the background for memory all the time: only one on screen is a failure
  if (!name || (exit.reason === LOW_MEMORY && !exit.visible)) return;
  Sentry.captureException(new Error(`ArcanaExit${name}${exit.visible ? '' : 'Background'}`));
}
const reported = new Map<string, number>();
export function reportError(error: Error, code = 'unexpected') {
  if (!config.errorsDsn) return;
  const key = `${code}:${error.message}`;
  if (Date.now() - (reported.get(key) ?? 0) < 60000) return;
  reported.set(key, Date.now());
  Sentry.captureException(error, { tags: { code } });
}
export async function sendErrorProbe() {
  Sentry.captureException(new Error('ArcanaMobileDeliveryProbe'));
  if (!await Sentry.flush()) throw new Error('Error report was not delivered');
}
export function sendNativeCrashProbe() {
  if (config.errorsDsn) crashProbe();
}
export function sendCppCrashProbe() {
  if (config.errorsDsn) nativeCrashProbe();
}
