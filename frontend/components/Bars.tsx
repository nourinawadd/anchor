// Bars with their number on top, standing on one line: focus time and recall
// accuracy in Analytics. What goes under the line is the caller's.
import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Txt, useUI } from '../ui';

/** `value` null = nothing to draw. `says` is for VoiceOver. */
export type Bar = { value: number | null; height: number; says: string };

export default function Bars({ bars, height, width, corner, grow }: {
  bars: Bar[];
  /** Of the whole drawing, with the numbers and the line. */
  height: number;
  /** Of one bar. */
  width: number;
  corner: number;
  /** 0 → 1 while the bars grow. */
  grow?: Animated.Value;
}) {
  const c = useUI();
  return (
    <View style={[st.plot, { height, borderBottomColor: c.line }]}>
      {bars.map((b, i) => {
        const h = Math.max(1, Math.round(b.height));
        return (
          <View key={i} style={st.col} accessible accessibilityLabel={b.says}>
            {b.value !== null && (
              <>
                <Txt t="tiny12" tone="muted" numberOfLines={1} maxFontSizeMultiplier={1.2} style={st.value}>{b.value}</Txt>
                <Animated.View style={{
                  width, height: grow ? grow.interpolate({ inputRange: [0, 1], outputRange: [1, h] }) : h,
                  borderWidth: 1, borderBottomWidth: 0, borderColor: c.line, backgroundColor: c.water,
                  borderTopLeftRadius: Math.min(corner, h - 1), borderTopRightRadius: Math.min(corner, h - 1),
                }} />
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  plot:  { flexDirection: 'row', borderBottomWidth: 1 },
  col:   { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  value: { lineHeight: 15 },
});
