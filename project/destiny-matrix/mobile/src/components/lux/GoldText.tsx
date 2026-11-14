import { useId, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextProps, type TextStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';
import { fonts } from '../ui';
import { goldFoil, lightFoil } from './palette';
import { useScheme } from '../../theme/scheme';

const STOPS = [0, 0.32, 0.47, 0.62, 1];
const base: TextStyle = { fontFamily: fonts.display, fontSize: 40, lineHeight: 48, paddingBottom: 3, fontVariant: ['lining-nums'] };
type Line = Parameters<NonNullable<TextProps['onTextLayout']>>[0]['nativeEvent']['lines'][number];

// Gradient fill is painted per laid-out line with SVG: MaskedView redraws every frame on Android.
// The measuring Text stays almost invisible: transparent text renders black inside fading parents.
export function GoldText({ children, style, light = false, ...props }: TextProps & {
  children: string; style?: StyleProp<TextStyle>; light?: boolean;
}) {
  const scheme = useScheme();
  const [lines, setLines] = useState<Line[]>([]);
  const [referenceCapHeight, setReferenceCapHeight] = useState(0);
  const id = useId().replace(/\W/g, '');
  const typography: TextStyle = StyleSheet.flatten([base, style]) ?? {};
  const colors = light ? lightFoil : goldFoil;
  const { fontScale, scale: density } = useWindowDimensions();
  const scale = props.allowFontScaling === false ? 1
    : props.maxFontSizeMultiplier ? Math.min(fontScale, props.maxFontSizeMultiplier) : fontScale;
  // Android scales large SP sizes nonlinearly. Match native glyph metrics, including pixel rounding.
  const referenceSize = Math.ceil(100 * density) / density;
  const size = referenceCapHeight && lines[0] ? referenceSize * lines[0].capHeight / referenceCapHeight : 0;
  if (scheme === 'light') {
    return <Text {...props} accessibilityRole={props.accessibilityRole ?? 'header'}
      style={[typography, { color: light ? '#ffffff' : '#16283c' }]}>{children}</Text>;
  }
  return <View accessible accessibilityRole={props.accessibilityRole ?? 'header'} accessibilityLabel={children}>
    <Text testID="gold-font-metrics" accessible={false} importantForAccessibility="no" pointerEvents="none" allowFontScaling={false}
      style={[s.measure, s.reference, { fontFamily: typography.fontFamily,
        fontWeight: typography.fontWeight, fontStyle: typography.fontStyle }]}
      onTextLayout={event => setReferenceCapHeight(event.nativeEvent.lines[0]?.capHeight ?? 0)}>{' '}</Text>
    <Text {...props} accessible={false} importantForAccessibility="no" style={[typography, s.measure]}
      onTextLayout={event => setLines(event.nativeEvent.lines)}>{children}</Text>
    {size > 0 && <Svg pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0.85" y2="1">
          {colors.map((color, i) => <Stop key={i} offset={STOPS[i]} stopColor={color} />)}
        </LinearGradient>
      </Defs>
      {lines.map((line, i) => <SvgText key={i} x={line.x} y={line.y + line.ascender} fill={`url(#${id})`}
        fontFamily={typography.fontFamily} fontWeight={typography.fontWeight} fontStyle={typography.fontStyle}
        fontFeatureSettings="'lnum'" fontSize={size} letterSpacing={typography.letterSpacing === undefined ? undefined : typography.letterSpacing * scale}>
        {line.text.replace(/\s+$/, '')}
      </SvgText>)}
    </Svg>}
  </View>;
}

const s = StyleSheet.create({
  measure: { color: 'transparent', opacity: 0.001 },
  reference: { position: 'absolute', left: 0, top: 0, width: 150, fontSize: 100, lineHeight: 120 },
});
