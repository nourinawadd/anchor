// "What kind of session is this?" Study or Other (docs/gamification.md §3).
// Only Study sessions get Recall Cards.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { GlassButton } from '../Glass';
import { colors, spacing, radii, fontSize } from '../../constants/theme';
import { hSelection } from '../../utils/haptics';
import type { SessionType } from '../../utils/recall';

const OPTIONS: { key: SessionType; label: string }[] = [
  { key: 'STUDY', label: 'Study' },
  { key: 'OTHER', label: 'Other' },
];

export default function SessionTypeToggle({ value, onChange }: {
  value: SessionType; onChange: (t: SessionType) => void;
}) {
  return (
    <View>
      <Text style={styles.label}>What kind of session is this?</Text>
      <View style={styles.track}>
        {OPTIONS.map(o => {
          const on = o.key === value;
          return (
            <GlassButton
              key={o.key}
              style={[styles.option, on && styles.optionOn]}
              onPress={() => { hSelection(); onChange(o.key); }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`${o.label} session`}
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.text, on && styles.textOn]}>{o.label}</Text>
            </GlassButton>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label:    { fontSize: fontSize.sm, fontWeight: '600', color: colors.muted, textAlign: 'center', marginBottom: spacing.sm },
  track:    { flexDirection: 'row', backgroundColor: colors.border, borderRadius: radii.full, padding: 3 },
  option:   { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full },
  optionOn: { backgroundColor: colors.ink },
  text:     { fontSize: fontSize.sm + 1, fontWeight: '600', color: colors.inkSoft },
  textOn:   { color: colors.white },
});
