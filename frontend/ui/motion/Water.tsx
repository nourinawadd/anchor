// The sea at the bottom of a card, with or without the paper boat.
import React, { useMemo, useState } from 'react';
import { Animated as RNAnimated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { easeIn, easeOut, loop, mix } from './curves';
import { Layer, Picture } from './parts';

/** A row of waves 80 pt long and 12 pt high (6 up, 6 down), closed at the bottom. */
export function wavePath(from: number, y: number, to: number, bottom: number): string {
  const n = Math.ceil((to - from) / 40);
  return `M${from} ${y}q20-12 40 0${'t40 0'.repeat(Math.max(0, n - 1))}V${bottom}H${from}Z`;
}

type Props = {
  /** Height of the water, from the wave line's box to the bottom. */
  tall: number;
  /** Where the middle of the boat is: points from the left, or a share of the width (0.5 = middle). Leave out for water alone. */
  boat?: number;
  /** Boat size. */
  size?: number;
  /** Fades the boat alone, for Welcome: the sea stays while the boat leaves with its page. */
  boatOpacity?: RNAnimated.AnimatedInterpolation<number>;
  /** Set when the parent's width is known; otherwise it measures itself. */
  width?: number;
  style?: StyleProp<ViewStyle>;
};

export function Water({ tall, boat, size = 74, boatOpacity, width, style }: Props) {
  const [measured, setMeasured] = useState(0);
  const w = width ?? measured;
  return (
    <View
      style={[{ height: tall, width: width ?? '100%' }, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={width === undefined ? e => setMeasured(e.nativeEvent.layout.width) : undefined}
    >
      {w > 0 && <Sea w={w} tall={tall} boat={boat !== undefined && boat <= 1 ? boat * w : boat} size={size} boatOpacity={boatOpacity} />}
    </View>
  );
}

function Sea({ w, tall, boat, size, boatOpacity }: { w: number; tall: number; boat?: number; size: number; boatOpacity?: Props['boatOpacity'] }) {
  const c = useUI();
  const { clock, still } = useMotion();
  // Slide the water so a crest is under the boat when its sway starts:
  // every boat then makes the same move at the same time.
  const under = (((boat ?? 0) % 80) + 80) % 80;
  const wide = w + 260;
  const [front, back] = useMemo(() => [wavePath(-100, 12, wide, tall + 20), wavePath(-100, 9, wide, tall + 20)], [wide, tall]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: under - (still ? 0 : 80 * loop(clock.value, 4000)) }] }), [under, still]);
  const b = useAnimatedStyle(() => ({ transform: [{ translateX: under + (still ? 0 : -80 + 80 * loop(clock.value, 7000)) }] }), [under, still]);
  const sway = useAnimatedStyle(() => {
    if (still) return { transform: [{ translateY: 0 }, { rotate: '0deg' }] };
    const k = loop(clock.value, 4000) * 4;
    const i = Math.floor(k), p = k - i;
    const e = i % 2 === 0 ? easeIn(p) : easeOut(p);
    const y = i === 0 ? mix(0, 5, e) : i === 1 ? mix(5, 10, e) : i === 2 ? mix(10, 5, e) : mix(5, 0, e);
    const r = i === 0 ? mix(0, 6, e) : i === 1 ? mix(6, 0, e) : i === 2 ? mix(0, -6, e) : mix(-6, 0, e);
    return { transform: [{ translateY: y }, { rotate: `${r}deg` }] };
  });
  const sheet = { position: 'absolute', left: -100, top: 0, width: wide + 100, height: tall } as const;
  return (
    <>
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        <Layer style={[sheet, b]}>
          <Svg width={wide + 100} height={tall} viewBox={`-100 0 ${wide + 100} ${tall}`}><Path d={back} fill={c.waterBack} /></Svg>
        </Layer>
      </View>
      {boat !== undefined && (
        <RNAnimated.View style={[StyleSheet.absoluteFill, boatOpacity && { opacity: boatOpacity }]}>
          <Layer style={[{ position: 'absolute', left: boat - size / 2, top: 12 - size * 0.8077, width: size, height: size, transformOrigin: ['50%', '76%', 0] }, sway]}>
            <Picture name="boat-dry" size={size} />
          </Layer>
        </RNAnimated.View>
      )}
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        <Layer style={[sheet, a]}>
          <Svg width={wide + 100} height={tall} viewBox={`-100 0 ${wide + 100} ${tall}`}><Path d={front} fill={c.water} stroke={c.line} strokeWidth={1.2} /></Svg>
        </Layer>
      </View>
    </>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
