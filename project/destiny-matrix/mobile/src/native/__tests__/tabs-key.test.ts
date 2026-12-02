import { expect, it } from '@jest/globals';
import { tabsKey } from '../tabs';

const navigation = (state: ReturnType<Parameters<typeof tabsKey>[0]['getState']>) => ({ getState: () => state, dispatch: () => {}, goBack: () => {} });

it('takes the tabs navigator key from the stack: the tab bar state has none', () => {
  expect(tabsKey(navigation({ index: 1, routes: [{ name: '(tabs)', state: { key: 'navigator:0-0', routes: [] } }, { name: 'settings' }] })))
    .toBe('navigator:0-0');
  expect(tabsKey(navigation(undefined))).toBeUndefined();
});
