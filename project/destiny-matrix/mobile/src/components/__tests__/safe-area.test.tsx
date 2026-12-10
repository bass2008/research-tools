import { expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { SafeArea } from '../safeArea';

const insets = { top: 48, right: 0, bottom: 24, left: 0 };

it('pads from the provider on the very first render, only on the edges asked for', async () => {
  await render(<SafeAreaInsetsContext.Provider value={insets}><SafeArea testID="area" edges={['top', 'left', 'right']} style={{ flex: 1 }} /></SafeAreaInsetsContext.Provider>);
  const style = Object.assign({}, ...[screen.getByTestId('area').props.style].flat(2));
  expect(style).toMatchObject({ flex: 1, paddingTop: 48, paddingBottom: 0 });
});

it('without a provider (tests, previews) it pads nothing', async () => {
  await render(<SafeArea testID="area" edges={['top']} />);
  expect(Object.assign({}, ...[screen.getByTestId('area').props.style].flat(2))).toMatchObject({ paddingTop: 0 });
});
