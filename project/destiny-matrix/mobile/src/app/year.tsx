import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Keyboard, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { yearPoints } from '@/lib/yearMatrix';
import { yearModel } from '@/lib/yearLinks';
import { D } from '@/lib/i18n';
import { useMe } from '../state/Me';
import { useApp } from '../state/AppState';
import { useRemote } from '../state/useRemote';
import { isNumberTextMap } from '../native/contracts';
import { AppLink } from '../components/AppLink';
import { DateFields, birthCheck } from '../components/DateFields';
import { ChartCover } from '../components/ChartCover';
import { TabHeading } from '../components/TabHeading';
import { Body, Field, Page, RemoteStatus, RichText } from '../components/ui';
import { ResultHeading } from '../components/ResultHeading';

import { DeckFan, GoldText, LuxButton, LuxCard, Ornament, Reveal, TarotCard } from '../components/lux';
import { CARD } from '../components/cardSize';

export default function Year() {
  const { locale, t } = useApp();
  const { me } = useMe();
  const params = useLocalSearchParams<{ birth?: string; year?: string }>();
  const [birth, setBirth] = useState(params.birth ?? me?.birth ?? '');
  const [year, setYear] = useState(params.year ?? String(new Date().getFullYear()));
  const [chosen, setChosen] = useState<{ birth: { y: number; m: number; d: number }; year: number } | null>(() => {
    if (!params.birth) return null;
    try {
      matrixForLocale(locale).calculate(params.birth, 'f');
      const [y, m, d] = params.birth.split('-').map(Number);
      const forecast = Number(params.year ?? new Date().getFullYear());
      return Number.isInteger(forecast) && forecast >= 1900 && forecast <= 2200
        ? { birth: { y, m, d }, year: forecast } : null;
    } catch { return null; }
  });
  const model = useMemo(() => chosen ? yearModel(locale, chosen.birth, chosen.year) : null, [chosen, locale]);
  const points = useMemo(() => chosen ? yearPoints(chosen.birth, chosen.year) : null, [chosen]);
  const meanings = useRemote(chosen ? '/year-meanings' : null, isNumberTextMap);
  useFocusEffect(useCallback(() => {
    // opened from a link («Посмотреть схему года»), Back returns there instead of to a form never seen
    if (!chosen || params.birth) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setChosen(null); return true; });
    return () => back.remove();
  }, [chosen, params.birth]));
  return <Page reveal key={chosen ? 'result' : 'form'}>
    {!chosen ? <>
      <TabHeading luxury title={t('Ваш год', 'Your year')}
        eyebrow={t('Ваш личный ритм', 'Your personal rhythm')} />
      <DeckFan />
      <LuxCard style={{ gap: 22, padding: 24 }}>
        <GoldText style={{ fontSize: 29, lineHeight: 35 }}>
          {t('Дата рождения и год', 'Birth date and year')}
        </GoldText>
        <Ornament />
        <DateFields value={birth} onChange={setBirth} luxury />
        <Field testID="forecast-year" label={t('Год', 'Year')}
          keyboardType="number-pad" value={year} onChangeText={setYear} selectTextOnFocus maxLength={4} />
        <LuxButton testID="calculate-year" title={t('Рассчитать год', 'Calculate year')} onPress={() => {
          const check = birthCheck(birth, locale);
          if (!('iso' in check)) throw new Error(check.message);
          const date = check.iso; matrixForLocale(locale).calculate(date, 'f');
          const n = Number(year);
          if (!Number.isInteger(n) || n < 1900 || n > 2200) {
            throw new Error(t('Выберите год от 1900 до 2200', 'Choose a year from 1900 to 2200'));
          }
          const [y, m, d] = date.split('-').map(Number);
          Keyboard.dismiss(); setChosen({ birth: { y, m, d }, year: n });
        }} />
      </LuxCard>
    </> : points && model && <>
      <ResultHeading luxury title={t('Ваш личный год', 'Your personal year')}
        eyebrow={t('Ритм и возможности', 'Rhythm & possibilities')}
        editLabel={t('Изменить', 'Edit details')} onEdit={() => setChosen(null)} />
      <ChartCover luxury showDetails title={t('Схема года', 'Year chart')} dates={[String(chosen.year)]}
        subtitle={matrixForLocale(locale).birthLabel(`${chosen.birth.y}-${String(chosen.birth.m).padStart(2, '0')}-${String(chosen.birth.d).padStart(2, '0')}`)}
        points={points} year links={model.links}
        caption={model.copy.sub.replace('в браузере', 'на устройстве').replace('in your browser', 'on your device')} />
      <RemoteStatus {...meanings} />
      {(['E', 'P1', 'P2', 'P3'] as const).map((key, index) => <Reveal key={key} order={index % 2}>
        <LuxCard>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
            <TarotCard n={points[key]} width={CARD.m} shine={false} />
            <View style={{ flex: 1 }}>
              <GoldText style={{ fontSize: 29, lineHeight: 35 }}>
                {`${D.yearLinks.points[locale][key][0]} · ${points[key]}`}
              </GoldText>
            </View>
          </View>
          <Ornament />
          {meanings.data?.[points[key]] && <RichText text={meanings.data[points[key]]} />}
          <AppLink href={`/encyclopedia/year/${points[key]}`} label={t('Значение аркана на год', 'Meaning of this year arcanum')} />
        </LuxCard>
      </Reveal>)}
      <GoldText style={{ fontSize: 29, lineHeight: 35 }}>{`${model.copy.title}${model.accent ?? D.individualLinks.titleAccent[locale]}`}</GoldText>
      <Ornament />
      {model.links.map(link => <Reveal key={link.keys.join('-')}>
        <LuxCard>
          <GoldText style={{ fontSize: 29, lineHeight: 35 }}>
            {`${link.n} · ${link.keys.map(k => model.role(k)).join(', ')}`}
          </GoldText>
          <Body muted>{model.rarity(link.p)}</Body>
          {model.explain(link, n => String(n)).map((p, i) => <RichText key={i} text={p} />)}
          <AppLink href={`/encyclopedia/year/${link.n}`} label={t('Значение аркана на год', 'Meaning of this year arcanum')} />
        </LuxCard>
      </Reveal>)}
    </>}
  </Page>;
}
