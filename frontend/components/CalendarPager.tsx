// Paging for the Calendar, timed from a recording of Apple Calendar: the days
// follow the finger with the next page attached, and what's under them pages
// across a moment later.
//
// A pager is one shared value counting pages (…, 0, 1, 2, …). Page n sits at
// (n - pos) widths. The count only ever goes on from where it is, so nothing is
// put back in place after a slide (no flicker) and a slide can be interrupted.
import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing, useAnimatedStyle, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';

// Both jump straight to the end when Reduce Motion is on (Reanimated's default).
const FOLLOW = { duration: 440, easing: Easing.bezier(0.35, 0, 0.25, 1) };

/** The part the finger let go of: carries on at the finger's speed (pages per second). */
export const settle = (pos: SharedValue<number>, page: number, velocity = 0) => {
  pos.value = withSpring(page, { mass: 1, stiffness: 210, damping: 29, overshootClamping: true, velocity });
};
/** The part that follows, or both when an arrow was tapped. */
export const follow = (pos: SharedValue<number>, page: number) => {
  pos.value = withTiming(page, FOLLOW);
};

/**
 * One page. The current one takes up space; its neighbours float beside it,
 * out of reach of touches and VoiceOver.
 */
export function Page({ n, pos, width, current, style, children }: {
  n: number; pos: SharedValue<number>; width: number; current: boolean;
  style?: StyleProp<ViewStyle>; children: React.ReactNode;
}) {
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: (n - pos.value) * width }] }), [n, width]);
  return (
    <Animated.View
      style={[{ width }, !current && styles.beside, style, move]}
      pointerEvents={current ? 'auto' : 'none'}
      accessibilityElementsHidden={!current}
      importantForAccessibility={current ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </Animated.View>
  );
}

/** The window the day pages slide behind. Its height moves with them (months have 4 to 6 weeks). */
export function PageWindow({ height, children }: { height: number; children: React.ReactNode }) {
  const size = useAnimatedStyle(() => ({ height: withTiming(height, FOLLOW) }), [height]);
  return <Animated.View style={[styles.window, size]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  beside: { position: 'absolute', top: 0, left: 0 },
  window: { overflow: 'hidden' },
});
