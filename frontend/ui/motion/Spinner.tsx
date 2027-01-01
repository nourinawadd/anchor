// Loading: a porthole with the sea rolling and rising in it. Everywhere the app waits.
import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { loop, mix, swing } from './curves';
import { Layer } from './parts';

/** One wave is as wide as the porthole: an 80 wide box, two of them and a bit to slide. */
const SEA = 'M0 12q20-24 40 0t40 0t40 0t40 0V100H0Z';

/** 34 in a screen or a card, 20 in a button. `color` is for a button: its text's colour. */
export function Spinner({ size = 34, color, style }: { size?: number; color?: string; style?: StyleProp<ViewStyle> }) {
  const c = useUI();
  const { clock, still } = useMotion();
  const sea = useAnimatedStyle(() => ({
    transform: [
      { translateX: still ? 0 : -size * loop(clock.value, 1300) },
      { translateY: size * (still ? 0.4 : mix(0.58, 0.2, swing(clock.value, 1500))) },
    ],
  }), [size, still]);
  return (
    <View style={[st.place, style]} accessible accessibilityRole="progressbar" accessibilityLabel="Loading">
      <View style={[st.glass, { width: size, height: size, borderRadius: size / 2, borderColor: color ?? c.line, backgroundColor: color ? 'transparent' : c.solid }]}>
        <Layer style={[{ position: 'absolute', left: -1, top: -1, width: size * 2, height: size * 1.25 }, sea]}>
          <Svg width={size * 2} height={size * 1.25} viewBox="0 0 160 100">
            <Path d={SEA} fill={color ?? c.water} fillOpacity={color ? 0.6 : 1} stroke={color ?? c.line} strokeWidth={80 / size} />
          </Svg>
        </Layer>
      </View>
    </View>
  );
}

/**
 * The same porthole for pull to refresh: first in the ScrollView, whose RefreshControl has `tintColor="transparent"`
 * (iOS doesn't let an app draw that one). It sits in the gap iOS opens above the content.
 * `top`: the safe area's top inset, when the screen's header is inside the ScrollView.
 */
export function PullSpinner({ on, top }: { on: boolean; top?: number }) {
  if (!on || Platform.OS !== 'ios') return null;
  return <Spinner size={30} style={[st.pull, { top: top ? top - 52 : -45 }]} />;
}

const st = StyleSheet.create({
  place: { alignItems: 'center', justifyContent: 'center' },
  glass: { borderWidth: 1, overflow: 'hidden' },
  pull:  { position: 'absolute', left: 0, right: 0 },
});
