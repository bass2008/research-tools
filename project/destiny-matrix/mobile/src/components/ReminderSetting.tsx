import { useState } from 'react';
import { Alert, Linking, Modal, Platform, Pressable, Switch, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useApp } from '../state/AppState';
import { useReminder } from '../state/Reminder';
import { useMe } from '../state/Me';
import { dailyNative, reminderTime } from '../native/dailyNative';
import { Body, Card, Heading, colors, fonts } from './ui';
import { c } from '../theme/scheme';

export function ReminderSetting({ settings = false }: { settings?: boolean }) {
  const { t, locale } = useApp();
  const { state, ready, change } = useReminder();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // iOS has no picker dialog of its own (DateTimePickerAndroid is Android's): the time wheel opens in a sheet
  const [wheel, setWheel] = useState<Date | null>(null);
  const time = reminderTime(state);
  const { me } = useMe();
  // the reminder is modules/arcana-daily: a native part without it (an update over an older build) shows nothing
  if (!dailyNative) return null;
  const label = me ? t(`Напоминать о моём дне в ${time}`, `Remind me of my day at ${time}`)
    : t(`Напоминать о теме дня в ${time}`, `Remind me of today’s theme at ${time}`);
  const lead = me ? t('Напоминать о моём дне в', 'Remind me of my day at') : t('Напоминать о теме дня в', 'Remind me of today’s theme at');
  const update = async (enabled: boolean, hour?: number, minute?: number) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (!await change(enabled, hour, minute)) Alert.alert(
        t('Разрешите уведомления', 'Allow notifications'),
        t('Включите уведомления Arcana Sense в настройках телефона.', 'Enable Arcana Sense notifications in your phone settings.'),
        [{ text: t('Позже', 'Later'), style: 'cancel' },
          { text: t('Настройки', 'Settings'), onPress: () => { void Linking.openSettings(); } }]);
    } catch { setError(t('Не удалось сохранить напоминание. Попробуйте ещё раз.', 'Could not save the reminder. Please try again.')); }
    finally { setBusy(false); }
  };
  const pick = () => Platform.OS === 'ios' ? setWheel(new Date(2026, 0, 1, state.hour, state.minute))
    : DateTimePickerAndroid.open({ value: new Date(2026, 0, 1, state.hour, state.minute),
      mode: 'time', is24Hour: true, onChange: (event, date) => {
        if (event.type === 'set' && date) void update(state.enabled, date.getHours(), date.getMinutes());
      } });
  const sheet = <Modal visible={!!wheel} transparent animationType="slide" onRequestClose={() => setWheel(null)}>
    <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }} onPress={() => setWheel(null)} />
    <View testID="reminder-time-sheet" style={{ backgroundColor: c('#fffaf0'), paddingBottom: 28, borderTopLeftRadius: 18, borderTopRightRadius: 18 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 16 }}>
        <Pressable testID="reminder-time-cancel" accessibilityRole="button" hitSlop={8} onPress={() => setWheel(null)}>
          <Text style={{ fontFamily: fonts.body, fontSize: 16, color: colors.ink }}>{t('Отмена', 'Cancel')}</Text>
        </Pressable>
        <Pressable testID="reminder-time-done" accessibilityRole="button" hitSlop={8}
          onPress={() => { const at = wheel; setWheel(null); if (at) void update(state.enabled, at.getHours(), at.getMinutes()); }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.teal }}>{t('Готово', 'Done')}</Text>
        </Pressable>
      </View>
      {wheel && <DateTimePicker testID="reminder-time-wheel" value={wheel} mode="time" display="spinner" style={{ alignSelf: 'center' }}
        locale={locale === 'en' ? 'en_GB' : 'ru_RU'} onChange={(_, date) => { if (date) setWheel(date); }} />}
    </View>
  </Modal>;
  // the time is chosen right in the line, on «Сегодня» as in the settings
  const row = <View style={{ gap: 8 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={{ flexShrink: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.ink }}>{lead}</Text>
      <Pressable testID="reminder-time" accessibilityRole="button" disabled={!ready || busy} onPress={pick} hitSlop={8}
        accessibilityLabel={t(`Изменить время, ${time}`, `Change time, ${time}`)}
        style={({ pressed }) => ({ minHeight: 34, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1, borderColor: c('#8fc7c1'),
          backgroundColor: c('#eef8f6'), justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.teal, fontVariant: ['tabular-nums'] }}>{time}</Text>
      </Pressable>
      <View style={{ flex: 1 }} />
      <Switch testID="reminder-toggle" accessibilityLabel={label} value={state.enabled}
        style={{ minWidth: 44, minHeight: 44 }}
        disabled={!ready || busy} onValueChange={value => { void update(value); }}
        trackColor={{ false: c('#d9d3c6'), true: c('#087b75') }} thumbColor={c("#fffaf0")} />
    </View>
    {!!error && <Body>{error}</Body>}
    {Platform.OS === 'ios' && sheet}
  </View>;
  if (!settings) return row;
  return <Card><Heading>{t('Утреннее напоминание', 'Morning reminder')}</Heading>{row}</Card>;
}
