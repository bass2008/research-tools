import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { FlexWidget, ImageWidget, TextWidget, requestWidgetUpdate,
  type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { widgetDeck } from './widgetDeck';
import { dailyNative } from '../native/dailyNative';
import { widgetModel } from './widgetModel';
import { c } from '../theme/scheme';

function CardImage({ arcanum, width }: { arcanum: number; width: number }) {
  return <FlexWidget style={{ padding: 2, borderRadius: 7,
    backgroundGradient: { from: c('#f3dc9b'), to: c('#a77a2a'), orientation: 'TOP_BOTTOM' } }}>
    <FlexWidget style={{ width, height: width * 680 / 520, overflow: 'hidden', borderRadius: 5 }}>
      <ImageWidget image={widgetDeck[arcanum]!} imageWidth={width} imageHeight={width * 680 / 520} />
    </FlexWidget>
  </FlexWidget>;
}

function DailyWidget({ model, width, height }: {
  model: ReturnType<typeof widgetModel>; width: number; height: number;
}) {
  const tall = height >= width * 0.85;
  const align = tall ? 'center' as const : 'left' as const;
  const imageWidth = tall ? Math.min(110, Math.max(54, (height - 190) / 1.35)) : Math.min(84, Math.max(46, (height - 36) / 1.5));
  const text = <FlexWidget style={tall ? { width: 'match_parent', alignItems: 'center', marginTop: 10 }
    : { flex: 1, marginLeft: 14, justifyContent: 'center' }}>
    {!tall && <TextWidget text={model.label} maxLines={1} style={{ fontSize: 9, letterSpacing: 1.8, color: c('#d8b766'),
      fontFamily: 'Manrope-Regular', marginBottom: 5 }} />}
    <TextWidget text={model.cardTitle} maxLines={2} style={{ fontSize: tall ? 19 : 17, color: c('#f6e7bf'), textAlign: align,
      fontFamily: 'CormorantGaramond-SemiBold', marginBottom: 4 }} />
    <TextWidget text={model.title} maxLines={tall ? 3 : 2} truncate="END" style={{ fontSize: 11, color: c('#d6e2dc'),
      textAlign: align, fontFamily: 'Manrope-Regular', marginBottom: 6 }} />
    {!!model.month && <TextWidget text={model.month} maxLines={2} style={{ fontSize: 10, color: c('#7fc9bf'),
      textAlign: align, fontFamily: 'Manrope-Regular', marginBottom: 6 }} />}
    <TextWidget text="✦ Arcana Sense" style={{ fontSize: 12, color: c('#b89a5a'), fontFamily: 'CormorantGaramond-SemiBold' }} />
  </FlexWidget>;
  return <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: model.uri }}
    accessibilityLabel={`${model.label}. ${model.cardTitle}. ${model.title}. ${model.month}`}
    style={{ width, height, padding: 3, borderRadius: 24,
      backgroundGradient: { from: c('#e9cf8a'), to: c('#8a6420'), orientation: 'TL_BR' } }}>
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', padding: 14, borderRadius: 21,
      flexDirection: tall ? 'column' : 'row', alignItems: 'center', justifyContent: 'center',
      backgroundGradient: { from: c('#0d3a3a'), to: c('#061a1d'), orientation: 'TL_BR' } }}>
      {tall && <TextWidget text={model.label} maxLines={1} style={{ fontSize: 9, letterSpacing: 1.8, color: c('#d8b766'),
        fontFamily: 'Manrope-Regular', marginBottom: 10 }} />}
      <CardImage arcanum={model.arcanum} width={imageWidth} />
      {text}
    </FlexWidget>
  </FlexWidget>;
}

async function readModel() {
  const [locale, raw] = await Promise.all([
    SecureStore.getItemAsync('arcana.locale'), SecureStore.getItemAsync('arcana.me'),
  ]);
  let birth: string | undefined;
  try { birth = raw ? JSON.parse(raw).birth : undefined; } catch { /* quiet: A damaged date must not hide today's theme. */ }
  return widgetModel(new Date(), locale === 'en' ? 'en' : 'ru', birth);
}

export async function widgetTaskHandler({ widgetAction, widgetInfo, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetInfo.widgetName !== 'DailyTheme') return;
  if (widgetAction !== 'WIDGET_DELETED') {
    const model = await readModel();
    renderWidget(<DailyWidget model={model} width={widgetInfo.width} height={widgetInfo.height} />);
  }
  await dailyNative?.schedule();
}

export async function updateDailyWidget() {
  if (Platform.OS !== 'android') return;
  const model = await readModel();
  await requestWidgetUpdate({ widgetName: 'DailyTheme',
    renderWidget: info => <DailyWidget model={model} width={info.width} height={info.height} /> });
  await dailyNative?.schedule();
}
