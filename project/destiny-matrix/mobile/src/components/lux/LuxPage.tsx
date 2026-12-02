import { useContext, type ReactNode, type Ref } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { ScrollMotion } from './motion';
import { c } from '../../theme/scheme';
import { useTabTop } from '../tabTop';
import { TabBarSlot } from '../tabBarSlot';
import { NewReadingWish } from '../NewReadingFab';

export function LuxPage({ children, scrollRef, newReading = true }: { children: ReactNode; scrollRef?: Ref<Animated.ScrollView>; newReading?: boolean }) {
  const scroll = useSharedValue(0);
  const top = useTabTop(scrollRef, true);
  const topBar = useContext(TabBarSlot);
  const onScroll = useAnimatedScrollHandler(event => { scroll.value = event.contentOffset.y; });
  return <LinearGradient colors={[c('#fffaf0'), c('#eee6d6'), c('#e3d4b8')]} locations={[0, 0.5, 1]} style={s.fill}>
    <SafeAreaView style={s.fill} edges={['top', 'left', 'right']}>
      {topBar}
      <KeyboardAvoidingView style={s.fill} behavior="padding">
        <ScrollMotion.Provider value={scroll}>
          <View style={s.fill}>
          <Animated.ScrollView ref={top} onScroll={onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={[s.page, newReading && { paddingBottom: 150 }]}>
            {children}
          </Animated.ScrollView>
          <NewReadingWish want={newReading} />
          </View>
        </ScrollMotion.Provider>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </LinearGradient>;
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  page: { flexGrow: 1, padding: 18, paddingTop: 18, paddingBottom: 32, gap: 22,
    width: '100%', maxWidth: 760, alignSelf: 'center' },
});
