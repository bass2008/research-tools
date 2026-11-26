/* global jest */
require('react-native-reanimated').setUpTests();

// the native web window does not exist under jest: the page address stands in for it
jest.mock('react-native-webview', () => {
  const { Text } = require('react-native');
  const WebView = ({ source }) => require('react').createElement(Text, { testID: 'web-window' }, source?.uri ?? '');
  return { __esModule: true, WebView, default: WebView };
});
jest.mock('@appmetrica/react-native-analytics', () => ({ __esModule: true,
  default: { activate: jest.fn(), reportEvent: jest.fn(), reportRevenue: jest.fn(), requestStartupParams: jest.fn() },
  StartupParams: { DEVICE_ID_KEY: 'appmetrica_device_id' } }));
