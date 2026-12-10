import { useEffect, useRef } from 'react';
import { report, reportedByRequest } from '../native/report';
import { PermissionsAndroid, Platform } from 'react-native';
import { useApp } from './AppState';
import { ApiError, isRecord } from '../native/http';
import { readDeviceData, writeDeviceData } from '../native/cache';
import { deletePushToken, onPush, pushAvailable, pushProject, pushProvider, pushToken } from '../native/push';
import { refreshUnread } from './unread';

const timeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow'; } catch { return 'Europe/Moscow'; } };

// Android 13+ asks once per install, right after the first sign-in: a refusal is not asked again on every launch
async function askOnce() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (await PermissionsAndroid.check(permission)) return;
  if (await readDeviceData('push-asked', (v): v is true => v === true).catch(() => /* quiet: the asked-once flag */ null)) return;
  await writeDeviceData('push-asked', true);
  await PermissionsAndroid.request(permission);
}

// Every notification of the bell also comes as a push (api/app/push.py): the phone's token belongs to the account
// signed in here, in this language; signing out takes it off the server and from the channel (RuStore or FCM)
export function PushRegistration() {
  const { session, api, ready, locale } = useApp();
  const latest = useRef(api);
  useEffect(() => { latest.current = api; }, [api]);
  const account = session && !session.deletion ? session.user.id : null;
  const registered = useRef<string | null>(null);
  // the push's notification is already on the server (api/app/push.py sends after the commit): the bell asks again
  useEffect(() => onPush(refreshUnread), []);
  useEffect(() => {
    if (!ready || !pushProvider()) return;
    if (account === null) {
      const token = registered.current;
      registered.current = null;
      if (token) {
        void latest.current('/mobile/push-token/delete', isRecord, { method: 'POST', body: { token }, anonymous: true }).catch(() => { /* quiet: the request reports itself */ });
        void deletePushToken().catch(() => { /* quiet: the server forgets the token above */ });
      }
      return;
    }
    let live = true;
    let stage = 'token';
    void (async () => {
      if (!await pushAvailable()) return;
      await askOnce();
      const token = await pushToken();
      if (!live) return;
      stage = 'register';
      await latest.current('/mobile/push-token', isRecord, { method: 'POST',
        body: { provider: pushProvider(), project: pushProject(), token, locale, time_zone: timeZone() } });
      registered.current = token;
    })().catch((error: unknown) => {
      // without a token or its registration push never comes, and nothing on screen says so
      if (!reportedByRequest(error)) report('PushFailed', stage === 'register' && error instanceof ApiError ? `register_${error.status}` : stage, 'push');
    });
    return () => { live = false; };
  }, [ready, account, locale]);
  return null;
}
