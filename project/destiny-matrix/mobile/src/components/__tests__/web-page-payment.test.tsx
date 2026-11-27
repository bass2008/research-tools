import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { APP_PAYS_TBANK, PAYMENT_MESSAGE } from '@/lib/inApp';
import { WebPage, inWindow, paymentRoute } from '../WebPage';

const mockPush = jest.fn();
type WebProps = { applicationNameForUserAgent?: string; onMessage: (e: unknown) => void; onShouldStartLoadWithRequest: (r: { url: string; isTopFrame?: boolean }) => boolean; source: { uri: string } };
const mockWeb: { props?: WebProps } = {};
jest.mock('react-native-webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const WebView = React.forwardRef(function WebView(props: WebProps, ref) {
    React.useImperativeHandle(ref, () => ({ reload: () => {}, goBack: () => {} }));
    mockWeb.props = props;
    return React.createElement(Text, { testID: 'web-window' }, '');
  });
  return { __esModule: true, WebView, default: WebView };
});
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useFocusEffect: () => {} }));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn(async () => ({ type: 'cancel' })), openBrowserAsync: jest.fn() }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ base: 'http://192.168.0.95:3000', locale: 'ru', session: { token: 't', user: { id: 1 } } }) }));
const mockNavigate = jest.fn(async (_href: string) => {});
jest.mock('../AppLink', () => ({ useNavigate: () => mockNavigate }));
const mockConfig: { local: boolean; store?: string } = { local: false };
jest.mock('../../native/config', () => ({ get config() { return mockConfig; } }));
const mockTrack = jest.fn();
jest.mock('../../native/analytics', () => ({ track: (...a: unknown[]) => mockTrack(...a) }));

const BANK = 'https://pay.linksecurepayment.com/7WEI4nyz';
const send = async (data: unknown, url = 'http://192.168.0.95:3000/ru/pay/single?m=1') => {
  await act(async () => { mockWeb.props!.onMessage({ nativeEvent: { data: JSON.stringify(data), url } }); });
};

beforeEach(() => { jest.clearAllMocks(); mockConfig.local = false; mockConfig.store = 'google'; });

it('the site hands over its payment link: the bank opens as a payment whatever its domain, and a closed tab checks the order', async () => {
  await render(<WebPage path="/pay" />);
  await send({ type: PAYMENT_MESSAGE, url: BANK });
  expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(BANK, 'arcanasense://pay');
  expect(mockPush).toHaveBeenCalledWith('/payment?latest=1');
});

it('ignores a payment message from another page, a non-https link and other messages', async () => {
  await render(<WebPage path="/pay" />);
  await send({ type: PAYMENT_MESSAGE, url: BANK }, 'https://evil.example/pay');
  await send({ type: PAYMENT_MESSAGE, url: 'http://pay.linksecurepayment.com/x' });
  await send({ type: 'other', url: BANK });
  await act(async () => { mockWeb.props!.onMessage({ nativeEvent: { data: 'not json', url: 'http://192.168.0.95:3000/ru/pay' } }); });
  expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
});

it('a payment finished in the bank returns by the app link: no extra «check the latest» screen', async () => {
  jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValueOnce({ type: 'success', url: 'arcanasense://pay/done?order=arcana-1-0123abcd' });
  await render(<WebPage path="/pay" />);
  await send({ type: PAYMENT_MESSAGE, url: BANK });
  expect(mockPush).not.toHaveBeenCalled();
  expect(mockTrack).toHaveBeenCalledWith('bank_opened');
  expect(mockTrack).not.toHaveBeenCalledWith('bank_closed');
});

it('a closed bank tab is counted and leads to the order check', async () => {
  await render(<WebPage path="/pay" />);
  await send({ type: PAYMENT_MESSAGE, url: BANK });
  expect(mockTrack).toHaveBeenCalledWith('bank_closed');
  expect(mockPush).toHaveBeenCalledWith('/payment?latest=1');
});

it('the window opens the site through its session and the page asked for, in the app language', async () => {
  await render(<WebPage path="/pay/single?m=42" />);
  expect(mockWeb.props!.source.uri).toBe(`http://192.168.0.95:3000/api/mobile/web-session?next=${encodeURIComponent('/ru/pay/single?m=42')}`);
});

describe('where a link of the site goes', () => {
  const go = (url: string, isTopFrame = true) => mockWeb.props!.onShouldStartLoadWithRequest({ url, isTopFrame });
  beforeEach(async () => { await render(<WebPage path="/pay" />); });

  it('the checkout pages stay in the window', () => {
    expect(go('http://192.168.0.95:3000/ru/pay/single?m=1')).toBe(true);
    expect(go('http://192.168.0.95:3000/ru/pay?for=all')).toBe(true);
    expect(go('http://192.168.0.95:3000/ru/individual?landing=1')).toBe(true);
    expect(go('http://192.168.0.95:3000/api/mobile/web-session?next=%2Fru%2Fpay')).toBe(true);
  });

  it('the site’s own bank return inside the window opens the app’s payment result', () => {
    expect(go('http://192.168.0.95:3000/ru/pay/done?order=arcana-12-0123abcd')).toBe(false);
    expect(mockPush).toHaveBeenCalledWith('/payment?order=arcana-12-0123abcd&outcome=done');
    expect(go('http://192.168.0.95:3000/ru/pay/fail?order=arcana-12-0123abcd')).toBe(false);
    expect(mockPush).toHaveBeenLastCalledWith('/payment?order=arcana-12-0123abcd&outcome=fail');
  });

  it('another page of the site opens the app’s own screen', () => {
    expect(go('http://192.168.0.95:3000/ru/report?m=7')).toBe(false);
    expect(mockNavigate).toHaveBeenCalledWith('https://arcana-sense.com/ru/report?m=7');
  });

  it('a site elsewhere opens in the browser: a bank link the site did not hand over is just a link', () => {
    expect(go(BANK)).toBe(false);
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(BANK);
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });

  it('frames and data pages are not navigations of the window', () => {
    expect(go('https://www.youtube.com/embed/x', false)).toBe(true);
    expect(go('about:blank')).toBe(true);
  });
});

it.each([
  ['arcanasense://pay/done?order=arcana-12-0123abcd', '/payment?order=arcana-12-0123abcd&outcome=done'],
  ['arcanasense://pay/fail?order=arcana-12-0123abcd', '/payment?order=arcana-12-0123abcd&outcome=fail'],
  ['arcanasense://pay/done', '/payment?latest=1'],
])('the bank return %s is the payment screen %s', (back, route) => {
  expect(paymentRoute(back)).toBe(route);
});

it.each([['/pay', true], ['/pay/single', true], ['/pay/done', false], ['/pay/fail', false], ['/individual', true],
  ['/matrix/individual/5', true], ['/matrix/individual-example/child', true], ['/refund', true], ['/report', false], ['/account', false]])(
  'the page %s is drawn in the window: %s', (page, drawn) => {
  expect(inWindow(page)).toBe(drawn);
});

it('a store build takes only an https bank; a local build also the stand’s fake bank on the home network', async () => {
  await render(<WebPage path="/pay" />);
  await send({ type: PAYMENT_MESSAGE, url: 'http://192.168.0.95:8021/pay/7000000' });
  expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  mockConfig.local = true;
  await send({ type: PAYMENT_MESSAGE, url: 'http://192.168.0.95:8021/pay/7000000' });
  expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith('http://192.168.0.95:8021/pay/7000000', 'arcanasense://pay');
});

it('a RuStore build signs its window so the site pays by T-Bank; another build does not', async () => {
  await render(<WebPage path="/pay" />);
  expect(mockWeb.props!.applicationNameForUserAgent).toBe('ArcanaSenseApp/1');
  mockConfig.store = 'rustore';
  await render(<WebPage path="/pay" />);
  expect(mockWeb.props!.applicationNameForUserAgent).toBe(`ArcanaSenseApp/1 ${APP_PAYS_TBANK}`);
});
