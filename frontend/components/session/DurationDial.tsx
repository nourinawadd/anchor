// The duration ring with − and + on each side. The screen decides what they
// change (minutes, or Pomodoro rounds) and what tapping the ring opens.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import CircularProgress from '../CircularProgress';
import { GlassButton } from '../Glass';
import { colors, spacing, radii, fontSize, ui } from '../../constants/theme';
import { hSelection } from '../../utils/haptics';
import { formatMinutes, ringProgress } from '../../utils/sessionSetup';

const RING = 180;

type Props = {
  minutes: number;
  /** Small line under "min", e.g. "2 × 25 min". */
  caption?: string;
  /** What − and + change, for VoiceOver: "duration" or "rounds". */
  stepName: string;
  canDecrease: boolean;
  canIncrease: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
  onPress: () => void;
  ringLabel: string;
};

export default function DurationDial({
  minutes, caption, stepName, canDecrease, canIncrease, onDecrease, onIncrease, onPress, ringLabel,
}: Props) {
  const step = (icon: 'remove' | 'add', enabled: boolean, onStep: () => void, label: string) => (
    <GlassButton
      style={[styles.btn, !enabled && styles.btnDisabled]}
      onPress={() => { hSelection(); onStep(); }}
      disabled={!enabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={22} color={colors.ink} />
    </GlassButton>
  );

  return (
    <View style={styles.row}>
      {step('remove', canDecrease, onDecrease, `Decrease ${stepName}`)}
      <TouchableOpacity
        onPress={() => { hSelection(); onPress(); }}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={`${ringLabel}, ${formatMinutes(minutes)}`}
      >
        <CircularProgress progress={ringProgress(minutes)} size={RING} color={colors.ink} trackColor={colors.border}>
          <View style={styles.center}>
            <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{minutes}</Text>
            <Text style={styles.unit} maxFontSizeMultiplier={1.2}>min</Text>
            {!!caption && (
              <Text style={styles.caption} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{caption}</Text>
            )}
          </View>
        </CircularProgress>
      </TouchableOpacity>
      {step('add', canIncrease, onIncrease, `Increase ${stepName}`)}
    </View>
  );
}

const styles = StyleSheet.create({
  row:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xxl },
  btn: {
    width: ui.hit, height: ui.hit, borderRadius: radii.full, backgroundColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  btnDisabled: { opacity: 0.4 },
  center:  { width: RING - 48, alignItems: 'center' },
  value:   { fontSize: fontSize.display, fontWeight: '700', color: colors.ink },
  unit:    { fontSize: fontSize.md, color: colors.muted },
  caption: { fontSize: fontSize.sm, color: colors.muted, marginTop: spacing.xxs },
});
