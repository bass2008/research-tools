import { View, useWindowDimensions, type TextStyle } from 'react-native';
import { Field, fonts, styles } from './ui';
import { useApp } from '../state/AppState';
import { c } from '../theme/scheme';
import type { Lang } from '@/lib/i18n/lang';
import { checkBirth } from '@/lib/today/model';

export function DateFields({ value, onChange, prefix = 'birth', label, luxury = false }: {
  value: string; onChange: (v: string) => void; prefix?: string; label?: string; luxury?: boolean;
}) {
  const { t } = useApp();
  const { fontScale } = useWindowDimensions();
  const [year = '', month = '', day = ''] = value.split('-');
  const put = (part: number, v: string) => { const date = [year, month, day]; date[part] = v.replace(/\D/g, ''); onChange(date.join('-')); };
  const input: TextStyle = {
    textAlign: 'center', paddingHorizontal: 6, minHeight: 56,
    fontVariant: ['lining-nums', 'tabular-nums'], borderWidth: 0, borderBottomWidth: 1,
    borderRadius: 0, backgroundColor: 'transparent', fontFamily: fonts.display, fontSize: 27,
    ...(luxury ? { borderWidth: 1, borderRadius: 10, borderColor: c('#c8ac7080'),
      backgroundColor: c('#fffdf5'), color: c('#79551d'), boxShadow: c('0 2px 6px #9a7a3020') } : {}),
  };
  return <View style={styles.row}>
    <View style={{ flex: 1 }}><Field label={label ? `${label} · ${t('День', 'Day')}` : t('День', 'Day')} testID={`${prefix}-day`} value={day} onChangeText={v => put(2, v)} keyboardType="number-pad" selectTextOnFocus maxLength={2} placeholder={t('ДД', 'DD')} style={input} /></View>
    <View style={{ flex: 1 }}><Field label={t('Месяц', 'Month')} testID={`${prefix}-month`} value={month} onChangeText={v => put(1, v)} keyboardType="number-pad" selectTextOnFocus maxLength={2} placeholder={t('ММ', 'MM')} style={input} /></View>
    <View style={{ flex: fontScale > 1.1 ? 1.6 : 1.3 }}><Field label={t('Год', 'Year')} testID={`${prefix}-year`} value={year} onChangeText={v => put(0, v)} keyboardType="number-pad" selectTextOnFocus maxLength={4} placeholder={t('ГГГГ', 'YYYY')} style={input} /></View>
  </View>;
}
export function isoDate(value: string) { const [y = '', m = '', d = ''] = value.split('-'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; }

export function birthCheck(value: string, lang: Lang) {
  const [y = '', m = '', d = ''] = value.split('-');
  return checkBirth({ d, m, y }, new Date(), lang);
}
