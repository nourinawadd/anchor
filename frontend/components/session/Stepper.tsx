// A label with − / + buttons around a value. Used in the Breaks sheet.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GlassButton } from '../Glass';
import { colors, spacing, radii, fontSize } from '../../constants/theme';
import { hSelection } from '../../utils/haptics';

export default function Stepper({ label, value, min, max, step = 1, unit, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onChange: (v: number) => void;
}) {
  const atMin = value <= min;
  const atMax = value >= max;
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.controls}>
        <GlassButton
          style={[styles.btn, atMin && styles.btnDisabled]}
          onPress={() => { hSelection(); onChange(Math.max(min, value - step)); }}
          disabled={atMin}
          hitSlop={6}
          accessibilityLabel={`Decrease ${label}`}
        >
          <Ionicons name="remove" size={18} color={colors.ink} />
        </GlassButton>
        <Text style={styles.value}>{value}{unit ? ` ${unit}` : ''}</Text>
        <GlassButton
          style={[styles.btn, atMax && styles.btnDisabled]}
          onPress={() => { hSelection(); onChange(Math.min(max, value + step)); }}
          disabled={atMax}
          hitSlop={6}
          accessibilityLabel={`Increase ${label}`}
        >
          <Ionicons name="add" size={18} color={colors.ink} />
        </GlassButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label:    { fontSize: fontSize.md, color: colors.inkSoft },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  btn: {
    width: 34, height: 34, borderRadius: radii.full, backgroundColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  btnDisabled: { opacity: 0.4 },
  value: { minWidth: 64, textAlign: 'center', fontSize: fontSize.md, fontWeight: '700', color: colors.ink },
});
