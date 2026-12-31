// The timer as a still control: New session, Minutes. The running session uses SessionDial.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { useUI } from '../ThemeProvider';
import { Anchor, DIAL_BOX, DIAL_H, DIAL_W, GLASS, RING, TICK_RIGHT, TICKS } from './dialParts';
import { Water } from './Water';

/**
 * New session is 226 wide. level: how high the water stands, 318 (empty) to 40 (full).
 * Put the number on top of it as children.
 */
export function TimerDial({ width = 226, level = 172, children }: { width?: number; level?: number; children?: React.ReactNode }) {
  const c = useUI();
  const u = width / DIAL_W;
  const small = width < 280;
  return (
    <View style={{ width, height: DIAL_H * u }}>
      <View style={{ position: 'absolute', left: GLASS.left * u, top: GLASS.top * u, width: GLASS.size * u, height: GLASS.size * u, borderRadius: (GLASS.size * u) / 2, overflow: 'hidden', backgroundColor: c.glass }}>
        <View style={{ width: GLASS.size, height: GLASS.size, transform: [{ scale: u }], transformOrigin: [0, 0, 0] }}>
          <Water width={330} tall={338 - level} style={{ position: 'absolute', left: -19, top: level - 38 }} />
        </View>
      </View>
      <Svg style={StyleSheet.absoluteFill} width={width} height={DIAL_H * u} viewBox={DIAL_BOX} fill="none">
        <G stroke={c.line} strokeLinecap="round">
          <Path d={RING} strokeWidth={small ? 3 : 2.5} />
          <Path d={TICKS + TICK_RIGHT} strokeWidth={small ? 2 : 1.5} />
        </G>
        <Anchor small={small} />
      </Svg>
      {children}
    </View>
  );
}
