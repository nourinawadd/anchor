// The Focus mode sheet: each mode with its full description, and the blocked
// apps when the selected mode blocks them (docs/focus-modes.md).
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomSheet from '../BottomSheet';
import { SettingsRow, SettingsSection } from '../SettingsList';
import { ui } from '../../constants/theme';
import { hSelection } from '../../utils/haptics';
import type { FocusMode, ModeOption } from '../../utils/focusMode';

type Props = {
  visible: boolean;
  onClose: () => void;
  onDismiss: () => void;
  modes: readonly ModeOption[];
  selected: FocusMode;
  onSelect: (mode: FocusMode) => void;
  /** The "Blocked apps" row, or null to hide it. */
  blockedApps: { value: string; onPress: () => void } | null;
};

export default function FocusModeSheet({ visible, onClose, onDismiss, modes, selected, onSelect, blockedApps }: Props) {
  return (
    <BottomSheet visible={visible} onClose={onClose} onDismiss={onDismiss} title="Focus mode">
      <SettingsSection>
        {modes.map(m => {
          const on = m.key === selected;
          return (
            <TouchableOpacity
              key={m.key}
              style={styles.mode}
              onPress={() => { hSelection(); onSelect(m.key); }}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={`${m.label} mode`}
              accessibilityHint={m.description}
              accessibilityState={{ selected: on }}
            >
              <View style={styles.text}>
                <Text style={styles.label}>{m.label}</Text>
                <Text style={styles.description}>{m.description}</Text>
              </View>
              <Ionicons
                name={on ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={on ? ui.color.inkStrong : ui.color.border}
              />
            </TouchableOpacity>
          );
        })}
      </SettingsSection>
      {blockedApps && (
        <SettingsSection>
          <SettingsRow label="Blocked apps" value={blockedApps.value} onPress={blockedApps.onPress} />
        </SettingsSection>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  mode: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xl,
    paddingHorizontal: ui.space.xxl, paddingVertical: ui.space.xl,
  },
  text:        { flex: 1, gap: ui.space.xxs },
  label:       { ...ui.type.itemTitle, color: ui.color.ink },
  description: { ...ui.type.bodySm, color: ui.color.textMuted },
});
