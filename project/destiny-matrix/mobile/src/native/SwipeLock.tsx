import type { ComponentType } from 'react';
import { View, type ViewProps } from 'react-native';
import { requireNativeView } from 'expo';

type Props = ViewProps & { mode: 'gate' | 'page' | 'row' };
const registry = (globalThis as { expo?: { getViewConfig?: (module: string) => unknown } }).expo;
const native = (() => { try { return !!registry?.getViewConfig?.('ArcanaSwipe'); } catch { return false; } })();

// `gate` around the tab pager sends a scroll straight to the `page` under the finger and gives the pager only a
// clearly sideways swipe; `row` keeps a scroll down from a horizontal row inside a page (modules/arcana-swipe)
export const SwipeLock: ComponentType<Props> = native ? requireNativeView<Props>('ArcanaSwipe') : View;
