import { Platform } from 'react-native';
import { router, type Href } from 'expo-router';
import { TabActions } from 'expo-router/react-navigation';

const TAB = /^\/(matrix|compatibility|encyclopedia|individual)?(\?|$)/;

export const isTabPath = (path: string) => TAB.test(path);

// A tab opens where the tabs already are. A push, navigate or replace from a screen above them built a second copy of
// all five tabs: drawn anew, with its first swipes stalling, and kept in memory under the first.
export function openTab(href: Href) {
  router.dismissTo(href);
}

interface Below { key?: string; index?: number; routeNames?: string[]; routes: readonly { name: string }[] }
interface StackNavigation {
  getState(): { index?: number; routes: readonly { name: string; state?: Below }[] } | undefined;
  dispatch(action: ReturnType<typeof TabActions.jumpTo> & { target?: string }): void;
  goBack(): void;
}

// The tab bar's state comes from expo-router's standard navigation without the navigator's key: a jumpTo aimed at it
// reached no navigator. The key is in the stack's state.
export function tabsKey(navigation: StackNavigation) {
  return navigation.getState()?.routes.find(route => route.name === '(tabs)')?.state?.key;
}

// A plain tab press on a screen right above the tabs (the cabinet): the tab is switched underneath as by the tab bar,
// then the screen closes. Going there by address rebuilt the tabs' routes, and every tab re-rendered with its charts.
export function returnToTab(navigation: StackNavigation, name: string) {
  const state = navigation.getState();
  const below = state?.routes[(state.index ?? 0) - 1];
  const tabs = below?.name === '(tabs)' ? below.state : undefined;
  if (!tabs?.key || !tabs.routeNames?.includes(name)) return false;
  if (tabs.routes[tabs.index ?? 0]?.name !== name) navigation.dispatch({ ...TabActions.jumpTo(name), target: tabs.key });
  navigation.goBack();
  return true;
}

// A screen right over the tabs leaves them in place: an ordinary card detached them, drew them once more at the end of
// its slide and attached them again on the way back, with every picture re-uploaded (the cabinet's return: 27–59 ms →
// ~20). The tabs keep their GPU memory meanwhile, so a screen opened from such a screen is an ordinary card again.
// That card detaches the tabs anyway; the screen under it then stays a card too, or the way back to it brought back
// both at once (65–130 ms frames), and the tabs come back on its own return as they used to.
// iOS keeps the screen below anyway, and a modal there would slide up and lose the edge swipe back.
const covered = new Set<string>();
export function overTabs({ route, navigation }: { route: { key?: string }; navigation: { getState?: () => { routes: { key: string; name: string }[] } | undefined } }) {
  const routes = navigation.getState?.()?.routes ?? [];
  // options are worked out before the pushed screen joins the state: then it is going on top of the last one
  const index = routes.findIndex(item => item.key === route.key);
  if (route.key && index >= 0 && index < routes.length - 1) covered.add(route.key);
  const below = routes[(index < 0 ? routes.length : index) - 1];
  return Platform.OS === 'android' && below?.name === '(tabs)' && !covered.has(route.key ?? '')
    ? { presentation: 'transparentModal' as const, animation: 'ios_from_right' as const }
    // said outright: with no presentation, a screen above a modal one is shown as a modal too
    : { presentation: 'card' as const };
}
