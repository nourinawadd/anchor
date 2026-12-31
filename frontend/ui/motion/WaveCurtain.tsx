// The big wave that crosses the screen, bottom to top, when a session ends. It lives at the root of the app,
// above every screen: the screens change while it covers everything.
import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { loop } from './curves';
import { Layer } from './parts';

/** The whole crossing. */
export const WAVE_MS = 2400;

export type WaveCurtainHandle = {
  /**
   * Runs the wave. `covered` is called when no part of the screen can be seen: change the screen there,
   * without a slide. The wave stays (and keeps moving sideways) until `covered` is done, then goes on up.
   */
  run: (covered: () => void | Promise<void>) => Promise<void>;
};

export const WaveCurtain = forwardRef<WaveCurtainHandle>(function WaveCurtain(_, ref) {
  const { width, height } = useWindowDimensions();
  const { still } = useMotion();
  const [on, setOn] = useState(false);
  const u = useSharedValue(0);
  const busy = useRef(false);

  // On the 844-pt design screen the wave goes from 870 to -1220 and covers everything at -130.
  const from = height + 26, way = 2 * height + 402;
  const at = Math.acos(1 - (2 * (from + 130)) / way) / Math.PI;

  useImperativeHandle(ref, () => ({
    run: async covered => {
      if (still || busy.current) { await covered(); return; }
      busy.current = true;
      u.value = 0;
      setOn(true);
      const go = (a: number, b: number) => new Promise<void>(done => {
        u.value = withTiming(b, { duration: (b - a) * WAVE_MS, easing: Easing.linear }, () => { runOnJS(done)(); });
      });
      try {
        await go(0, at);
        await covered();
        await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))); // the new screen is drawn
      } finally {
        await go(at, 1);
        setOn(false);
        busy.current = false;
      }
    },
  }), [still, at, u]);

  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: from - way * (0.5 - Math.cos(u.value * Math.PI) / 2) }] }), [from, way]);
  if (!on) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Layer style={[{ position: 'absolute', left: 0, top: 0, width, height: height + 256 }, rise]}><Waves width={width} body={height + 156} /></Layer>
    </View>
  );
});

function band(y: number, bottom: number, from: number, to: number): string {
  const n = Math.ceil((to - from) / 65);
  return `M${from} ${y}q32.5-34 65 0${'t65 0'.repeat(n - 1)}V${bottom}q-32.5 34 -65 0${'t-65 0'.repeat(n - 1)}Z`;
}

export function Waves({ width, body }: { width: number; body: number }) {
  const c = useUI();
  const { clock } = useMotion();
  const wide = Math.ceil((width + 260) / 130) * 130;
  const d = useMemo(() => [band(30, body, 0, wide), band(64, body + 14, 0, wide), band(104, body + 30, 0, wide)], [body, wide]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: -130 * loop(clock.value, 2600) }] }));
  const b = useAnimatedStyle(() => ({ transform: [{ translateX: -130 + 130 * loop(clock.value, 2000) }] }));
  const e = useAnimatedStyle(() => ({ transform: [{ translateX: -130 * loop(clock.value, 1600) }] }));
  const h = body + 60;
  return (
    <>
      {[a, b, e].map((s, i) => (
        <Layer key={i} style={[{ position: 'absolute', left: 0, top: 0, width: wide, height: h }, s]}>
          <Svg width={wide} height={h} viewBox={`0 0 ${wide} ${h}`}><Path d={d[i]} fill={c.curtain[i]} stroke={c.line} strokeWidth={1.4} /></Svg>
        </Layer>
      ))}
    </>
  );
}
