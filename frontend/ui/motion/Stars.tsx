// Small stars above the water, at night only. Each card has its own list, placed so no star sits behind text.
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { mix, swing } from './curves';
import { Layer } from './parts';

/** x and y in points on a 350-wide card. size: 1 and 2 are dots, 3 is the four-pointed star. */
export type Star = [x: number, y: number, size: 1 | 2 | 3];

function One({ star, i, scale, clock, still, color }: { star: Star; i: number; scale: number; clock: SharedValue<number>; still: boolean; color: string }) {
  const [x, y, size] = star;
  // slow and out of step with each other, so the sky is never busy
  const half = (2.6 + ((i * 7) % 5) * 0.55) * 1000;
  const delay = -((i * 1.7) % 6) * 1000;
  const four = size === 3;
  const d = four ? 8 : size === 1 ? 1.5 : 2.3;
  const twinkle = useAnimatedStyle(() => {
    const k = still ? 1 : swing(clock.value, half, delay);
    return { opacity: mix(0.22, 0.85, k), transform: [{ scale: four ? mix(0.72, 1, k) : 1 }] };
  }, [half, delay, still, four]);
  return (
    <Layer style={[{ position: 'absolute', left: x * scale - d / 2, top: y - d / 2, width: d, height: d }, !four && { borderRadius: d, backgroundColor: color }, twinkle]}>
      {four && <Svg width={8} height={8} viewBox="0 0 8 8"><Path d="M4 0Q4.4 3.6 8 4Q4.4 4.4 4 8Q3.6 4.4 0 4Q3.6 3.6 4 0Z" fill={color} /></Svg>}
    </Layer>
  );
}

function Sky({ at, width }: { at: Star[]; width: number }) {
  const c = useUI();
  const { clock, still } = useMotion();
  return <>{at.map((s, i) => <One key={i} star={s} i={i} scale={width / 350} clock={clock} still={still} color={c.star} />)}</>;
}

/** Put it first inside the card, behind the water and the text. */
export function Stars({ at }: { at: Star[] }) {
  const c = useUI();
  const [width, setWidth] = useState(0);
  const list = useMemo(() => at, [at]);
  if (!c.night) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && <Sky at={list} width={width} />}
    </View>
  );
}
