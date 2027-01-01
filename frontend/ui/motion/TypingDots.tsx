// Three dots that rise one after the other: an answer is on its way. In a chat, inside a glass Bubble.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { loop, mix, track } from './curves';
import { Layer } from './parts';

const ROUND = 1200, STEP = 160; // ms: one round, and how much later each next dot starts

function Dot({ i, clock, still }: { i: number; clock: SharedValue<number>; still: boolean }) {
  const c = useUI();
  const move = useAnimatedStyle(() => {
    const k = still ? 0 : track(loop(clock.value, ROUND, i * STEP), [0, 0.25, 0.5, 1], [0, 1, 0, 0]);
    return { opacity: still ? 1 : mix(0.4, 1, k), transform: [{ translateY: -4 * k }] };
  }, [i, still]);
  return <Layer style={[s.dot, { backgroundColor: c.muted }, move]} />;
}

/** As high as one line of the answer, so the bubble doesn't jump. With Reduce Motion the dots stay still. */
export function TypingDots() {
  const { clock, still } = useMotion();
  return <View style={s.row}>{[0, 1, 2].map(i => <Dot key={i} i={i} clock={clock} still={still} />)}</View>;
}

const s = StyleSheet.create({
  row: { height: 21, flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
});
