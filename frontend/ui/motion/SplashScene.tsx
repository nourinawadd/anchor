// The opening scene: the octopus comes up, lets the anchor down on its line, pulls it up again and dives.
// It plays once per cold start. Board: SplashOcto.
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Backdrop } from '../kit/Backdrop';
import { type } from '../theme';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { bezier, mix, swing } from './curves';
import { OctoReady } from './octopus';
import { fill, Layer, Picture } from './parts';
import { Water } from './Water';

// The board loops every 6 s. In the app: 0 → HOLD plays, it waits there until the app is ready, then LEAVE → DONE plays.
const LOOP = 6000;
export const HOLD = 0.3833 * LOOP;   // 2.3 s: everything is out and still
export const LEAVE = 0.7833 * LOOP;  // 4.7 s: the anchor starts to go up
export const DONE = 0.9667 * LOOP;   // 5.8 s: the octopus is gone

type Stop = [at: number, value: number, curve?: [number, number, number, number]];
/** Keyframes where each stop says how to get to the next one. */
function run(p: number, stops: Stop[]): number {
  'worklet';
  if (p <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (p <= stops[i][0]) {
      const [a, va, curve] = stops[i - 1], [b, vb] = stops[i];
      const x = (p - a) / (b - a);
      return va + (vb - va) * (curve ? bezier(curve[0], curve[1], curve[2], curve[3], x) : x);
    }
  }
  return stops[stops.length - 1][1];
}

type Props = {
  /** The app has loaded its data and knows which screen comes next. */
  ready: boolean;
  onDone: () => void;
  /** Tests only: show the scene at this moment, in ms of the 6 s loop. */
  at?: number;
};

export function SplashScene({ ready, onDone, at }: Props) {
  const c = useUI();
  const { width, height } = useWindowDimensions();
  const { still } = useMotion();
  const ms = useSharedValue(at ?? (still ? HOLD : 0));
  const settled = useRef(false);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const finished = useRef(false);

  const finish = () => { if (!finished.current) { finished.current = true; onDone(); } };
  const leave = () => {
    if (still) { finish(); return; }
    ms.value = LEAVE;
    ms.value = withTiming(DONE, { duration: DONE - LEAVE, easing: Easing.linear }, () => { runOnJS(finish)(); });
  };
  const hold = () => { settled.current = true; if (readyRef.current) leave(); };

  useEffect(() => {
    if (at !== undefined) return;
    if (still) { const w = setTimeout(hold, 900); return () => clearTimeout(w); }
    ms.value = withTiming(HOLD, { duration: HOLD, easing: Easing.linear }, () => { runOnJS(hold)(); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready && settled.current && !finished.current) leave();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => { if (at !== undefined) ms.value = at; }, [at, ms]);

  // Drawn on the 390 × 844 board, kept at the bottom of the screen; smaller on short phones.
  const k = Math.min(1, height / 844, width / 390);

  const octo = useAnimatedStyle(() => ({
    transform: [{ translateY: run(ms.value / LOOP, [[0, 330, [0.3, 1.35, 0.5, 1]], [0.175, 0], [0.2833, 0, [0, 0, 0.58, 1]], [0.3083, 7, [0.42, 0, 0.58, 1]], [0.3833, 0], [0.85, 0, [0.6, 0, 0.8, 0.4]], [0.9667, 330]]) }],
  }));
  const { clock } = useMotion();
  const bob = useAnimatedStyle(() => {
    const s = still ? 0.5 : swing(clock.value, 2000);
    return { transform: [{ translateY: still ? 0 : mix(3, -3, s) }, { rotate: `${still ? 0 : mix(-1.4, 1.4, s)}deg` }] };
  }, [still]);
  const lineAt = (p: number, from: number, to: number) => {
    'worklet';
    return run(p, [[0, from], [0.1667, from, [0.5, 0.1, 0.7, 1]], [0.2917, to], [0.7833, to, [0.42, 0, 1, 1]], [0.8583, from]]);
  };
  const line = useAnimatedStyle(() => ({ opacity: lineAt(ms.value / LOOP, 0, 1), transform: [{ scaleY: lineAt(ms.value / LOOP, 0.26, 1) }] }));
  const down = useAnimatedStyle(() => ({ opacity: lineAt(ms.value / LOOP, 0, 1), transform: [{ translateY: lineAt(ms.value / LOOP, -104, 0) }] }));
  const name = useAnimatedStyle(() => {
    const p = ms.value / LOOP;
    return {
      opacity: run(p, [[0, 0], [0.1, 0, [0.22, 0.8, 0.3, 1]], [0.225, 1], [0.8917, 1], [0.9667, 0]]),
      transform: [{ translateY: run(p, [[0, 10], [0.1, 10, [0.22, 0.8, 0.3, 1]], [0.225, 0]]) }],
    };
  });

  const anchorPart = (top: number, tall: number) => (
    <>
      <Layer style={[{ position: 'absolute', left: 194.2, top, width: 1.6, height: tall, backgroundColor: c.line, transformOrigin: ['50%', 0, 0] }, line]} />
      <Layer style={[{ position: 'absolute', left: 143.5, top: 648, width: 98, height: 98 }, down]}><Picture name="anchor" size={98} /></Layer>
    </>
  );

  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (readyRef.current) finish(); }} accessibilityRole="button" accessibilityLabel="Anchor. Continue">
      <Backdrop />
      <Layer style={[{ position: 'absolute', left: 0, right: 0, top: 218 * k + Math.max(0, height - 844) / 2, alignItems: 'center' }, name]}>
        <Text allowFontScaling={false} style={[type.brand56, { color: c.ink }]}>Anchor</Text>
      </Layer>
      <View style={{ position: 'absolute', left: (width - 390) / 2, bottom: 0, width: 390, height: 844, transform: [{ scale: k }], transformOrigin: ['50%', '100%', 0] }}>
        {anchorPart(515, 145)}
        <Layer style={[{ position: 'absolute', left: 84, top: 368, width: 222, height: 222 }, octo]}>
          <Layer style={[fill, { transformOrigin: ['50%', '80%', 0] }, bob]}><OctoReady size={222} /></Layer>
        </Layer>
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 326 * k }}><Water tall={326 * k} /></View>
      {/* the line and the anchor again, faintly, over the water: seen through the sea */}
      <View style={{ position: 'absolute', left: (width - 390) / 2, bottom: 0, width: 390, height: 844, transform: [{ scale: k }], transformOrigin: ['50%', '100%', 0], opacity: 0.3 }} pointerEvents="none">
        <View style={{ position: 'absolute', left: 0, right: 0, top: 532, bottom: 0, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: 0, top: -532, width: 390, height: 844 }}>{anchorPart(532, 128)}</View>
        </View>
      </View>
    </Pressable>
  );
}
