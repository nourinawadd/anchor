// The gradient behind every screen: a violet light at the top right, a blue one on the left. It never moves.
// `soft`: drawn small and scaled up, for the one each screen carries. It looks the same (it's only soft
// light) and takes a sixteenth of the memory and the drawing time.
import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useUI } from '../ThemeProvider';

export const Backdrop = React.memo(function Backdrop({ soft = false }: { soft?: boolean }) {
  const { bg, night } = useUI();
  const { width, height } = useWindowDimensions();
  const k = Math.min(2, Math.max(1, width / 390)); // the lights grow with an iPad's width
  const n = (night ? 'N' : 'D') + (soft ? 'S' : '');
  const by = soft ? 4 : 1;
  return (
    <View
      style={soft ? { position: 'absolute', left: 0, top: 0, width: width / by, height: height / by, transform: [{ scale: by }], transformOrigin: '0 0' } : StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <Svg width={width / by} height={height / by} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <LinearGradient id={`bg${n}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={bg.top} /><Stop offset="1" stopColor={bg.bottom} /></LinearGradient>
          {[bg.b, bg.a].map((g, i) => (
            <RadialGradient key={i} id={`bg${n}${i}`} cx="0.5" cy="0.5" fx="0.5" fy="0.5" r="0.5">
              <Stop offset="0" stopColor={g.color} stopOpacity={1} />
              <Stop offset="0.76" stopColor={g.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        <Rect width={width} height={height} fill={`url(#bg${n})`} />
        {[bg.b, bg.a].map((g, i) => (
          <Ellipse key={i} cx={g.x * width} cy={g.y * height} rx={g.rx * k} ry={g.ry * k} fill={`url(#bg${n}${i})`} />
        ))}
      </Svg>
    </View>
  );
});
