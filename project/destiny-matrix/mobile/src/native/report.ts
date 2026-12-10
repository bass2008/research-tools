import { ApiError } from './http';

// our own fixed name and a code word for Hawk: native/errors.ts cleanEvent lets exactly this through
export const codeWord = (code: string) => {
  const word = code.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40);
  return /^[a-z_]/.test(word) ? word : `code_${word}`;
};

export function report(name: string, code: string, tag: string) {
  try {
    // lazy: the error SDK must not load with every module that only reports a failure
    (require('./errors') as typeof import('./errors')).reportError(new Error(`Arcana${name} ${codeWord(code)}`), tag);
  } catch { /* quiet: the screen still tells the person */ }
}

/** a failure already reported where it happened, with a text meant for the person: the button only shows it */
export class ShownError extends Error {}
/** the phone could not keep what the server already did (the session in its secure storage) */
export class DeviceStorageError extends ShownError {}

/** native/http.ts has reported it already (a timeout, a lost connection, a 5xx): a second event for one failure is noise */
export const reportedByRequest = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status >= 500);

/** the code a stopped purchase or check carries (BillingStop), the API's status, or «store» for the store SDK's own */
export const failureCode = (error: unknown) => {
  const own = error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string' ? (error as { code: string }).code : null;
  return own && !(error instanceof ApiError) ? own : error instanceof ApiError ? `api_${error.status || 'network'}` : 'store';
};
