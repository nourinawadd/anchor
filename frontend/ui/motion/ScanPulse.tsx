// The two rings behind the NFC tag while the phone is listening.
import React from 'react';
import { View } from 'react-native';
import { useAnimatedStyle } from 'react-native-reanimated';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { easeOut, loop, mix } from './curves';
import { Layer, Picture } from './parts';

/** 220 pt on the scan screen. `compact` is the 150 pt one in the end-session sheet. */
export function ScanPulse({ compact, label }: { compact?: boolean; label?: string }) {
  const c = useUI();
  const { clock, still } = useMotion();
  const size = compact ? 150 : 220, r = compact ? 100 : 170;
  const ring = { position: 'absolute', left: 25, top: 25, width: r, height: r, borderRadius: r / 2, backgroundColor: c.pulse } as const;
  const one = useAnimatedStyle(() => {
    if (still) return { opacity: 0.3, transform: [{ scale: 1.35 }] };
    const k = easeOut(loop(clock.value, 1500));
    return { opacity: mix(0.45, 0, k), transform: [{ scale: mix(0.7, 1.9, k) }] };
  });
  const last = compact ? 1.7 : 1.8;
  const two = useAnimatedStyle(() => {
    if (still) return { opacity: 0.12, transform: [{ scale: last }] };
    const k = easeOut(loop(clock.value, 1500, 750));
    return { opacity: mix(0.45, 0, k), transform: [{ scale: mix(0.7, 1.9, k) }] };
  });
  return (
    <View style={{ width: size, height: size }}>
      <Layer style={[ring, one]} />
      <Layer style={[ring, two]} />
      <Picture name="tag-logo" size={compact ? 112 : 176} style={{ position: 'absolute', left: compact ? 20 : 24, top: compact ? 18 : 22 }} label={label ?? 'NFC tag with the Anchor logo'} />
    </View>
  );
}
