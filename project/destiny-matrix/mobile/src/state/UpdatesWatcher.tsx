import { useEffect, useRef } from 'react';
import { report } from '../native/report';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import { useApp } from './AppState';
import { reportError } from '../native/errors';
import { isCritical } from '../native/updates';
import { buildKind } from '../native/build';
import { deviceId } from '../native/install';
import { fonts } from '../components/ui';

const AGAIN_MS = 10 * 60 * 1000;

const offline = (error: unknown) => /network|unable to resolve|failed to connect|offline/i.test(String(error));
const updateCode = (error: unknown) => /timeout|timed out/i.test(String(error)) ? 'timeout' : 'error';

// docs/mobile-requirements.md «Версии и обновления»: a JS update downloaded on a launch or a return to the app runs on
// the next launch; a critical one restarts the app at once with a short notice
export function UpdatesWatcher() {
  const { t, session } = useApp();
  const { isUpdatePending, downloadedUpdate, checkError, downloadError } = Updates.useUpdates();
  // the launch's own check (ON_LOAD) and its download fail here, not in check() below: they used to reach nobody
  useEffect(() => { if (checkError && !offline(checkError)) report('UpdateCheckFailed', updateCode(checkError), 'update_check'); }, [checkError]);
  useEffect(() => { if (downloadError && !offline(downloadError)) report('UpdateDownloadFailed', updateCode(downloadError), 'update_download'); }, [downloadError]);
  const account = session && !session.deletion ? String(session.user.id) : null;
  // the update server tells devices apart for the admin's «Устройства»: the account and the model ride along with every
  // update check (Expo-Extra-Params); a marked device gets the test channel on any build
  useEffect(() => {
    if (Updates.isEnabled) void Updates.setExtraParamAsync('account', account).catch(() => /* quiet: a device mark for the admin */ undefined);
  }, [account]);
  useEffect(() => {
    const model = String((Platform.constants as { Model?: unknown }).Model ?? '').replace(/[^\x20-\x7e]/g, '').slice(0, 64);
    if (Updates.isEnabled && model) void Updates.setExtraParamAsync('model', model).catch(() => /* quiet: a device mark for the admin */ undefined);
    if (Updates.isEnabled) void Updates.setExtraParamAsync('build', buildKind()).catch(() => /* quiet: a device mark for the admin */ undefined);
    if (Updates.isEnabled) void deviceId().then(id => id ? Updates.setExtraParamAsync('device', id) : undefined).catch(() => /* quiet: a device mark for the admin */ undefined);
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
      } catch { /* quiet: useUpdates above reports the same failure (checkError / downloadError) */ }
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
