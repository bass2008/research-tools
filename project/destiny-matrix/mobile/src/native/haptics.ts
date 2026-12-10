import * as Haptics from 'expo-haptics';

// feedback is never required: a phone without vibration or with it off answers with an error, and nothing is lost;
// inside then() even a module that throws at once stays here

export function chapterHaptic() {
  void Promise.resolve().then(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => {}); // quiet: optional feedback
}

export const lightHaptic = chapterHaptic;

export function selectionHaptic() {
  void Promise.resolve().then(() => Haptics.selectionAsync()).catch(() => {}); // quiet: optional feedback
}

export function purchaseHaptic() {
  void Promise.resolve().then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)).catch(() => {}); // quiet: optional feedback
}
