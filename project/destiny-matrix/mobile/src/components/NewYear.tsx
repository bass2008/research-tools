import type { ReactNode } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../state/AppState';
import { useBilling } from '../state/Billing';
import { useNewYear } from '../state/NewYear';
import { fonts } from './ui';
import { c, themed } from '../theme/scheme';

// The site's New Year pictures (web/public/img/newyear), drawn once to PNG: an SVG this detailed would be painted on
// the main thread in every copy of the top bar.
const garland = require('../../assets/newyear/garland.png');
const snowcap = require('../../assets/newyear/snowcap.png');
const corner = require('../../assets/newyear/corner.png');
const cornerRight = require('../../assets/newyear/corner-r.png');
const tree = require('../../assets/newyear/tree.png');
const treeWhite = require('../../assets/newyear/tree-white.png');
const hat = require('../../assets/newyear/hat.png');
const GARLAND = 204;

/** The fir garland with baubles under the top bar, as under the site's header. */
export function NyGarland() {
  const { design } = useNewYear();
  const { width } = useWindowDimensions();
  if (!design) return null;
  // tiles laid in a row, each at the site's 204×34: Android's «repeat» tiles the bitmap's own pixels, and on a 3.5×
  // screen the 102 px strip, shorter than 34 dp, showed again under itself
  return <View testID="ny-garland" pointerEvents="none" style={s.garland}>
    {Array.from({ length: Math.ceil(width / GARLAND) }, (_, i) => <Image key={i} source={garland} accessible={false} style={s.garlandTile} />)}
  </View>;
}

/** The Santa hat on the ring of the logo, as on the site's header (the logo's 52 units: the hat is 70×68 at −8, −14). */
export function NyHat({ size }: { size: number }) {
  const { design } = useNewYear();
  if (!design) return null;
  const unit = size / 52;
  return <Image testID="ny-hat" source={hat} accessible={false} pointerEvents="none"
    style={{ position: 'absolute', left: -8 * unit, top: -14 * unit, width: 70 * unit, height: 68 * unit }} />;
}

/** The discount over «Купить» while the sale is on and the price is T-Bank's (Google Play's prices are fixed). */
export function NyBuyBadge() {
  const { sale } = useNewYear();
  const { discount } = useBilling();
  if (!sale || discount == null) return null;
  // The anchor reaches past the narrow «Buy» button, so the pill sizes to its own text instead of the button's width.
  return <View testID="ny-buy-badge" pointerEvents="none" style={s.pctAnchor}>
    <View style={s.pct}><Text numberOfLines={1} maxFontSizeMultiplier={1} style={s.pctText}>−{discount}%</Text></View>
  </View>;
}

/** Snowy branches in the top corners of a paywall; `Spacer` keeps its first line clear of them. */
export function NyCorners() {
  const { design } = useNewYear();
  if (!design) return null;
  return <View testID="ny-corners" pointerEvents="none" style={s.corners}>
    <Image source={corner} accessible={false} style={[s.corner, { left: -8 }]} />
    <Image source={cornerRight} accessible={false} style={[s.corner, { right: -8 }]} />
  </View>;
}
export function NyCornersSpacer() {
  const { design } = useNewYear();
  return design ? <View style={{ height: 34 }} /> : null;
}

/** A snow cap on a buy button. */
export function NyCap({ children }: { children: ReactNode }) {
  const { design } = useNewYear();
  if (!design) return <>{children}</>;
  return <View>
    {children}
    {/* an image given only left and right keeps its own width on Android: the frame stretches, the image fills it */}
    <View testID="ny-snowcap" pointerEvents="none" style={s.cap}>
      <Image source={snowcap} resizeMode="stretch" accessible={false} style={s.fill} />
    </View>
  </View>;
}

/** The small fir tree that opens a New Year buy button. */
export function NyTree() {
  return <Image source={tree} accessible={false} style={s.tree} />;
}
export function useNyTree(): ReactNode {
  const { design } = useNewYear();
  return design ? <NyTree /> : null;
}

/** The red line with the reason and the date, over a paywall: the sale is on and the price is T-Bank's. */
export function NySaleLine() {
  const { t } = useApp();
  const { sale } = useNewYear();
  const { discount } = useBilling();
  if (!sale || discount == null) return null;
  const text = t(`Новогодняя скидка −${discount}% до 31 декабря`, `New Year sale −${discount}% until December 31`);
  return <LinearGradient testID="ny-sale-line" colors={[c('#e4483e'), c('#a8251e')]} style={s.kick}>
    <Image source={treeWhite} accessible={false} style={s.kickTree} />
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={s.kickText}>{text}</Text>
  </LinearGradient>;
}

const s = themed(() => StyleSheet.create({
  garland: { width: '100%', height: 34, flexDirection: 'row', overflow: 'hidden' },
  garlandTile: { width: GARLAND, height: 34 },
  pctAnchor: { position: 'absolute', top: -15, right: 0, left: -60, alignItems: 'flex-end' },
  pct: { paddingVertical: 4, paddingHorizontal: 7, borderWidth: 1.5,
    borderColor: c('#ffffff'), borderRadius: 999, backgroundColor: c('#c2362d'), boxShadow: c('0 4px 10px -4px #a8251ed9') },
  pctText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 12, color: c('#ffffff') },
  corners: { position: 'absolute', top: -6, left: 0, right: 0, height: 102 },
  corner: { position: 'absolute', top: 0, width: 160, height: 102 },
  cap: { position: 'absolute', top: -7, left: -3, right: -3, height: 13 },
  fill: { width: '100%', height: '100%' },
  tree: { width: 17, height: 18, marginRight: 8 },
  kick: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '100%',
    paddingVertical: 7, paddingLeft: 11, paddingRight: 14, borderRadius: 999, boxShadow: c('0 8px 16px -10px #a8251ee6') },
  kickTree: { width: 15, height: 16 },
  kickText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12.5, lineHeight: 16, color: c('#ffffff') },
}));
