// The Focus mode sheet: each mode with its full description, and the blocked
// apps when the selected mode blocks them (docs/focus-modes.md).
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import BottomSheet from '../BottomSheet';
import { Button, Card, Icon, SettingRow, Txt, useUI } from '../../ui';
import { hLight, hSelection } from '../../utils/haptics';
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
  const c = useUI();
  return (
    <BottomSheet visible={visible} onClose={onClose} onDismiss={onDismiss} title="Focus mode">
      <Card>
        {modes.map((m, i) => {
          const on = m.key === selected;
          return (
            <Pressable
              key={m.key}
              style={({ pressed }) => [styles.mode, i > 0 && { borderTopWidth: 1, borderTopColor: c.hair }, pressed && styles.pressed]}
              onPress={() => { hSelection(); onSelect(m.key); }}
              accessibilityRole="button"
              accessibilityLabel={`${m.label} mode`}
              accessibilityHint={m.description}
              accessibilityState={{ selected: on }}
            >
              <View style={[styles.radio, { borderColor: c.line, backgroundColor: on ? c.dark : c.solid }]}>
                {on && <Icon name="check" size={14} weight={2.4} color={c.onDark} />}
              </View>
              <View style={styles.text}>
                <Txt t={on ? 'strong15' : 'body15'}>{m.label}</Txt>
                <Txt t="small13" tone="muted">{m.description}</Txt>
              </View>
            </Pressable>
          );
        })}
      </Card>
      {blockedApps && (
        <Card>
          <SettingRow first label="Blocked apps" value={blockedApps.value} onPress={() => { hSelection(); blockedApps.onPress(); }} />
        </Card>
      )}
      <Button label="Done" onPress={() => { hLight(); onClose(); }} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  mode:    { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 11, paddingHorizontal: 16 },
  pressed: { opacity: 0.7 },
  radio:   { width: 24, height: 24, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  text:    { flex: 1, minWidth: 0 },
});
