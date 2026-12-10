import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AppState, Keyboard, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useApp } from '../state/AppState';
import { useDayJournal } from '../state/useDayJournal';
import { fonts } from './ui';
import { GoldText } from './lux/GoldText';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';

export function DayNote({ birth, date, arcanum }: { birth: string; date: string; arcanum: number }) {
  const { t } = useApp();
  const { fontScale } = useWindowDimensions();
  const minimumHeight = fontScale > 1 ? Math.ceil(46 * fontScale + 26) : 58;
  const { journal, days, ready, error } = useDayJournal(birth);
  const saved = days.find(day => day.date === date)?.note ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [height, setHeight] = useState(58);
  const pending = useRef<string | null>(null);
  const latest = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const value = pending.current;
    if (value === null) return;
    pending.current = null;
    void journal.saveNote(date, arcanum, value).catch(() => {
      if (pending.current === null && latest.current === value) pending.current = value;
    });
  }, [journal, date, arcanum]);
  useEffect(() => {
    const state = AppState.addEventListener('change', value => {
      if (value !== 'active') { flush(); input.current?.blur(); }
    });
    const keyboard = Keyboard.addListener('keyboardDidHide', () => input.current?.blur());
    return () => { state.remove(); keyboard.remove(); flush(); };
  }, [flush]);
  useFocusEffect(useCallback(() => () => { flush(); input.current?.blur(); }, [flush]));
  const value = draft ?? saved;
  const prompt = t('Что сегодня откликнулось?', 'What resonated today?');
  if (!ready) return error ? <Pressable accessibilityRole="button" onPress={() => { void journal.load().catch(() => { /* quiet: the journal shows its own error */ }); }}>
    <Text accessibilityRole="alert" style={s.message}>
      {t('Не удалось открыть заметку. Нажмите, чтобы повторить.', 'Could not open your note. Tap to retry.')}
    </Text>
  </Pressable> : null;
  return <View style={s.wrap}>
    {!editing && value.trim() ? <View testID="day-note-quote" style={s.quote}>
      <Text style={s.note}>{value}</Text>
      <Pressable testID="day-note-edit" accessibilityRole="button" onPress={() => setEditing(true)} style={s.edit}>
        <GoldText light accessibilityRole="text" style={s.link}>{t('Изменить', 'Edit')}</GoldText>
      </Pressable>
    </View> : <TextInput ref={input} testID="day-note-input" accessibilityLabel={prompt}
      placeholder={prompt} placeholderTextColor={c("#c9d6cf")} value={value} multiline
      autoFocus={editing} textAlignVertical="top" underlineColorAndroid="transparent"
      selectionColor={lux.goldLight} scrollEnabled={false}
      style={[s.input, { height: Math.max(minimumHeight, height) }]}
      onFocus={() => setEditing(true)}
      onContentSizeChange={event => setHeight(event.nativeEvent.contentSize.height)}
      onChangeText={text => {
        setEditing(true);
        setDraft(text);
        latest.current = text;
        pending.current = text;
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, 400);
      }}
      onBlur={() => { flush(); setEditing(false); }} />}
    {error === 'write' && <Pressable accessibilityRole="button" onPress={() => {
      if (pending.current !== null) flush();
      else void journal.visit(date, arcanum).catch(() => { /* quiet: a note kept on the phone only */ });
    }}>
      <Text accessibilityRole="alert" style={s.message}>
        {t('Не удалось сохранить. Нажмите, чтобы повторить.', 'Could not save. Tap to retry.')}
      </Text>
    </Pressable>}
  </View>;
}

const s = themed(() => StyleSheet.create({
  wrap: { gap: 8 },
  input: { borderWidth: 1, borderColor: c('#d8b86a66'), borderRadius: 12, paddingHorizontal: 14,
    paddingVertical: 12, fontFamily: fonts.body, fontSize: 14, lineHeight: 23,
    color: lux.cream, backgroundColor: c('#ffffff08') },
  quote: { borderLeftWidth: 2, borderLeftColor: lux.goldLight, paddingLeft: 16 },
  note: { fontFamily: fonts.body, fontSize: 15, lineHeight: 24, color: lux.cream },
  edit: { minWidth: 44, minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  link: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18 },
  message: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: lux.cream },
}));
