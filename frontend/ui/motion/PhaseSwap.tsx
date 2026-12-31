// The parts of the running-session screen around the timer (the word at the top right, the second line,
// the buttons) change over together with the timer when a break starts or ends.
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useMotion } from './clock';
import { clamp01 } from './curves';
import { Layer } from './parts';

/**
 * Both sides sit in the same place, at the bottom of this box. Give the box its place and size with `style`.
 * Break ends: the old side fades out 1.8–2.15 s after the boat leaves, the new one in at 2.15–2.55 s.
 * Break starts: out in the first 0.35 s, in at 0.5–0.9 s.
 */
export function PhaseSwap({ mode, focus, rest, style }: { mode: 'focus' | 'break'; focus: React.ReactNode; rest: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { still } = useMotion();
  const t = useSharedValue(10_000);
  const toFocus = useSharedValue(mode === 'focus');
  const was = useRef(mode);
  useEffect(() => {
    if (was.current === mode) return;
    was.current = mode;
    toFocus.value = mode === 'focus';
    if (still) return;
    t.value = 0;
    t.value = withTiming(3000, { duration: 3000, easing: Easing.linear });
  }, [mode, still, t, toFocus]);
  const a = useAnimatedStyle(() => ({ opacity: toFocus.value ? clamp01((t.value - 2150) / 400) : 1 - clamp01(t.value / 350) }));
  const b = useAnimatedStyle(() => ({ opacity: toFocus.value ? 1 - clamp01((t.value - 1800) / 350) : clamp01((t.value - 500) / 400) }));
  const side = (on: boolean, s: typeof a, children: React.ReactNode) => (
    <Layer style={[styles.side, s]} pointerEvents={on ? 'box-none' : 'none'} accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'}>{children}</Layer>
  );
  return <View style={style} pointerEvents="box-none">{side(mode === 'break', b, rest)}{side(mode === 'focus', a, focus)}</View>;
}

const styles = StyleSheet.create({ side: { position: 'absolute', left: 0, right: 0, bottom: 0 } });
