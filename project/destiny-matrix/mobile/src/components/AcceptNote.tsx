import { Text } from 'react-native';
import { D } from '@/lib/i18n';
import type { Lang as Locale } from '@/lib/i18n/lang';
import { useNavigate } from './AppLink';
import { fonts } from './ui';
import { lux } from './lux/palette';

export function AcceptNote({ testID, locale }: { testID: string; locale: Locale }) {
  const navigate = useNavigate();
  const link = { color: lux.teal, fontFamily: fonts.bold };
  return <Text testID={testID} style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.muted, textAlign: 'center' }}>
    {D.auth.acceptHead[locale]}{' '}
    <Text style={link} onPress={() => { void navigate('/terms'); }}>{D.auth.acceptTerms[locale]}</Text>{' '}
    {D.auth.acceptAnd[locale]}{' '}
    <Text style={link} onPress={() => { void navigate('/privacy'); }}>{D.auth.acceptPolicy[locale]}</Text>.
  </Text>;
}
