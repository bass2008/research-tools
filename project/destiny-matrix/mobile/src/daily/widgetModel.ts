import { forLocale as arcanaForLocale } from '@/lib/arcana';
import { selectionForDate } from './calendar';
import { dailyContent } from './content';
import { arcanumTitle } from './arcanumTitles';
import { dayNumber, monthNumber, parseBirth } from '@/lib/today/model';
import dayTextsRu from '@/lib/today/day-texts.ru.json';
import dayTextsEn from '@/lib/today/day-texts.en.json';

type DayText = { title: string; text: string; step: string };
const DAY_TEXTS = { ru: dayTextsRu, en: dayTextsEn } as Record<'ru' | 'en', Record<string, DayText>>;

export function widgetModel(now: Date, locale: 'ru' | 'en', birth?: string) {
  const parsed = parseBirth(birth);
  if (!parsed) {
    const day = selectionForDate(now);
    return { arcanum: day.arcanum, title: dailyContent(locale, day.arcanum).title, month: '', personal: false,
      cardTitle: `${day.arcanum} · ${arcanumTitle(locale, day.arcanum)}`,
      label: locale === 'ru' ? 'ТЕМА ДНЯ' : 'TODAY’S THEME', uri: 'arcanasense:///' };
  }
  const arcanum = dayNumber(parsed, now);
  const month = monthNumber(parsed, now.getFullYear(), now.getMonth() + 1);
  const date = now.toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long' });
  const text = DAY_TEXTS[locale][String(arcanum)];
  const title = text
    ? `${text.title.charAt(0).toUpperCase()}${text.title.slice(1)}. ${locale === 'ru' ? 'Шаг' : 'Step'}: ${text.step}`
    : arcanaForLocale(locale).arcanumShort(arcanum);
  return { arcanum, title, personal: true,
    month: `${locale === 'ru' ? 'Аркан месяца' : 'Month arcanum'} ${month} · ${arcanumTitle(locale, month)}`,
    cardTitle: `${arcanum} · ${arcanumTitle(locale, arcanum)}`,
    label: `${locale === 'ru' ? 'МОЙ ДЕНЬ' : 'MY DAY'} · ${date.toUpperCase()}`, uri: 'arcanasense:///' };
}
