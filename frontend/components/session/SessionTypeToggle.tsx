// "What kind of session is this?" Study or Other (docs/gamification.md §3).
// Only Study sessions get Recall Cards.
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Segmented, Txt } from '../../ui';
import { hSelection } from '../../utils/haptics';
import type { SessionType } from '../../utils/recall';

const OPTIONS: { id: SessionType; label: string; accessibilityLabel: string }[] = [
  { id: 'STUDY', label: 'Study', accessibilityLabel: 'Study session' },
  { id: 'OTHER', label: 'Other', accessibilityLabel: 'Other session' },
];

export default function SessionTypeToggle({ value, onChange }: {
  value: SessionType; onChange: (t: SessionType) => void;
}) {
  return (
    <View style={styles.row}>
      <Txt t="body14" tone="muted" style={styles.label}>What kind of session is this?</Txt>
      <View style={styles.toggle}>
        <Segmented items={OPTIONS} value={value} onChange={t => { hSelection(); onChange(t); }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row:    { flexDirection: 'row', alignItems: 'center', gap: 12 },
  label:  { flex: 1 },
  toggle: { width: 156 },
});
