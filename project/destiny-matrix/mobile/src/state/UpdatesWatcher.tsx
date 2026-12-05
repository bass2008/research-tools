import { useEffect, useRef } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import { useApp } from './AppState';
import { reportError } from '../native/errors';
import { isCritical } from '../native/updates';
import { buildKind } from '../native/build';
import { deviceId } from '../native/install';
import { fonts } from '../components/ui';

const AGAIN_MS = 10 * 60 * 1000;

const offline = (error: unknown) => /network|timeout|unable to resolve|failed to connect|offline/i.test(String(error));

// docs/mobile-requirements.md «Версии и обновления»: a JS update downloaded on a launch or a return to the app runs on
// the next launch; a critical one restarts the app at once with a short notice
export function UpdatesWatcher() {
  const { t, session } = useApp();
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates();
  const account = session && !session.deletion ? String(session.user.id) : null;
  // the update server tells devices apart for the admin's «Устройства»: the account and the model ride along with every
  // update check (Expo-Extra-Params); a marked device gets the test channel on any build
  useEffect(() => {
    if (Updates.isEnabled) void Updates.setExtraParamAsync('account', account).catch(() => undefined);
  }, [account]);
  useEffect(() => {
    const model = String((Platform.constants as { Model?: unknown }).Model ?? '').replace(/[^\x20-\x7e]/g, '').slice(0, 64);
    if (Updates.isEnabled && model) void Updates.setExtraParamAsync('model', model).catch(() => undefined);
    if (Updates.isEnabled) void Updates.setExtraParamAsync('build', buildKind()).catch(() => undefined);
    if (Updates.isEnabled) void deviceId().then(id => id ? Updates.setExtraParamAsync('device', id) : undefined).catch(() => undefined);
  }, []);
  const critical = isUpdatePending && isCritical(downloadedUpdate?.manifest);
  const last = useRef(0);
  useEffect(() => {
    if (!Updates.isEnabled) return;
    // the launch has just checked by itself (checkAutomatically ON_LOAD)
    last.current = Date.now();
    // the launch's own check ran: expo-updates fell back to the previous JS because this one failed to start
    if (Updates.isEmergencyLaunch) reportError(new Error('ArcanaUpdateEmergencyLaunch'), 'update_emergency');
    const check = async () => {
      if (Date.now() - last.current < AGAIN_MS) return;
      last.current = Date.now();
      try {
        const found = await Updates.checkForUpdateAsync();
        if (found.isAvailable) await Updates.fetchUpdateAsync();
      } catch (error) {
        if (!offline(error)) reportError(new Error('ArcanaUpdateDownloadFailed'), 'update_download');
      }
    };
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!critical) return;
    const timer = setTimeout(() => { void Updates.reloadAsync(); }, 1500);
    return () => clearTimeout(timer);
  }, [critical]);
  if (!critical) return null;
  return <View pointerEvents="none" style={s.notice}><Text testID="update-restart" style={s.text}>
    {t('Обновили приложение — перезапускаем', 'The app was updated — restarting')}</Text></View>;
}

const s = StyleSheet.create({
  notice: { position: 'absolute', left: 16, right: 16, bottom: 120, borderRadius: 14, padding: 14, backgroundColor: '#0b3b3a' },
  text: { fontFamily: fonts.bold, fontSize: 15, color: '#f3e7cd', textAlign: 'center' },
});
