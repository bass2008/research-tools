import { useContext } from 'react';
import { View, type ViewProps } from 'react-native';
import { SafeAreaInsetsContext, type Edge } from 'react-native-safe-area-context';

// The native SafeAreaView pads itself only after its first layout: a screen mounted anew (a tab's form turning into
// its reading) drew its first frames under the status bar, then jumped down. The provider's insets are known at once.
export function SafeArea({ edges, style, ...rest }: ViewProps & { edges: Edge[] }) {
  const insets = useContext(SafeAreaInsetsContext);
  const pad = (edge: Edge) => (insets && edges.includes(edge) ? insets[edge] : 0);
  return <View {...rest} style={[style, { paddingTop: pad('top'), paddingRight: pad('right'), paddingBottom: pad('bottom'), paddingLeft: pad('left') }]} />;
}
