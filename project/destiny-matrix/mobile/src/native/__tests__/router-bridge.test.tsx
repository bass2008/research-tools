import { expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { router } from 'expo-router';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ImperativeRoutingQueueBridge } = require('expo-router/build/global-state/routingQueueContext') as {
  ImperativeRoutingQueueBridge: (props: { enqueue: (action: unknown) => void; setTransitionMode: (mode: unknown) => void }) => null;
};

// patches/expo-router+*.patch: a recreated Android activity mounts its root before the old one unmounts; the old
// root's unmount left the global router throwing «unavailable before the first render» for good.
it('keeps the imperative router bound to the live root when an older root unmounts later', async () => {
  const older = jest.fn(), newer = jest.fn();
  const first = await render(<ImperativeRoutingQueueBridge enqueue={older} setTransitionMode={jest.fn()} />);
  await render(<ImperativeRoutingQueueBridge enqueue={newer} setTransitionMode={jest.fn()} />);
  await first.unmount();
  router.push('/settings');
  expect(newer).toHaveBeenCalledTimes(1);
  expect(older).not.toHaveBeenCalled();
});
