// The three rows on New Session: Name (typed in place), Focus mode and Breaks
// (each opens its sheet).
import React from 'react';
import { TextInput, StyleSheet } from 'react-native';
import { SettingsRow, SettingsSection } from '../SettingsList';
import { ui } from '../../constants/theme';

type Props = {
  name: string;
  onChangeName: (name: string) => void;
  modeLabel: string;
  onPressMode: () => void;
  breaksLabel: string;
  onPressBreaks: () => void;
};

export default function SetupRows({ name, onChangeName, modeLabel, onPressMode, breaksLabel, onPressBreaks }: Props) {
  return (
    <SettingsSection>
      <SettingsRow
        label="Name"
        right={
          <TextInput
            style={styles.input}
            placeholder="Optional"
            placeholderTextColor={ui.color.textMuted}
            value={name}
            onChangeText={onChangeName}
            maxLength={100}
            returnKeyType="done"
            accessibilityLabel="Session name"
          />
        }
      />
      <SettingsRow label="Focus mode" value={modeLabel} onPress={onPressMode} />
      <SettingsRow label="Breaks" value={breaksLabel} onPress={onPressBreaks} />
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  input: { flex: 3, alignSelf: 'stretch', padding: 0, fontSize: 14, color: ui.color.ink, textAlign: 'right' },
});
