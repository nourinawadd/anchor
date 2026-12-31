// A day as a round glass that fills up with that day's focus. Dashboard week strip, calendar month.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { fonts } from '../theme';
import { useUI } from '../ThemeProvider';
import { useMotion } from './clock';
import { loop } from './curves';
import { Layer } from './parts';

type Props = {
  day: number;
  /** Percent of the daily goal, 0–100. null: a future day or a day with nothing to show (number only). */
  goal: number | null;
  today?: boolean;
  /** false: today is bold but has no ring, for picking a date. */
  ring?: boolean;
  selected?: boolean;
  /** Outside the shown month. */
  outside?: boolean;
  /** 48 on the Dashboard, 42 in the calendar. */
  size?: number;
  accessibilityLabel?: string;
};

export function DayDrop({ day, goal, today, ring = true, selected, outside, size = 48, accessibilityLabel }: Props) {
  const c = useUI();
  const u = size / 56;
  const month = size < 48;
  const v = selected ? null : goal;
  const stroke = month ? 1.4 : 1.3;
  return (
    <View style={{ width: size, height: size }} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? `${day}${goal === null ? '' : `, ${goal}% of goal`}`}>
      {v !== null && v > 0 && (
        <View style={{ position: 'absolute', left: 6 * u, top: 6 * u, width: 44 * u, height: 44 * u, borderRadius: 22 * u, overflow: 'hidden', backgroundColor: c.dayFill }}>
          {v >= 100 ? <View style={[StyleSheet.absoluteFill, { backgroundColor: c.water }]} /> : <Fill u={u} y={50 - (44 * v) / 100} />}
        </View>
      )}
      <Svg style={StyleSheet.absoluteFill} width={size} height={size} viewBox="0 0 56 56" fill="none">
        {today && ring && <Circle cx={28} cy={28} r={26.5} stroke={c.line} strokeWidth={stroke} />}
        {selected && <Circle cx={28} cy={28} r={24} fill={c.dark} />}
        {v === 0 && <Circle cx={28} cy={28} r={22} fill={c.dayFill} />}
        {v !== null && (v > 0
          ? <Circle cx={28} cy={28} r={22} stroke={c.line} strokeWidth={stroke} />
          : <Circle cx={28} cy={28} r={22} stroke={c.line} strokeWidth={stroke} strokeDasharray={[3, 4]} opacity={0.6} />)}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.middle]}>
        <Text
          allowFontScaling={false}
          style={{ fontFamily: today || selected ? fonts.medium : fonts.regular, fontSize: (month ? 16.5 : 15) * u, color: selected ? c.onDark : outside ? c.muted : c.ink }}
        >
          {day}
        </Text>
      </View>
    </View>
  );
}

function Fill({ u, y }: { u: number; y: number }) {
  const c = useUI();
  const { clock, still } = useMotion();
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: still ? 0 : -24 * u * loop(clock.value, 4000) }] }), [u, still]);
  return (
    <Layer style={[{ position: 'absolute', left: -2 * u, top: -6 * u, width: 76 * u, height: 56 * u }, move]}>
      <Svg width="100%" height="100%" viewBox="4 0 76 56"><Path d={`M4 ${y}q6-5 12 0${'t12 0'.repeat(5)}V56H4Z`} fill={c.water} /></Svg>
    </Layer>
  );
}

const styles = StyleSheet.create({ middle: { alignItems: 'center', justifyContent: 'center' } });
