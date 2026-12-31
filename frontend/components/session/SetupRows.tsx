// The three rows on New Session: Name (typed in place), Focus mode and Breaks
// (each opens its sheet).
import React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Card, SettingRow, Txt, fonts, useUI } from '../../ui';
import { hSelection } from '../../utils/haptics';

type Props = {
  name: string;
  onChangeName: (name: string) => void;
  modeLabel: string;
  onPressMode: () => void;
  breaksLabel: string;
  onPressBreaks: () => void;
};

export default function SetupRows({ name, onChangeName, modeLabel, onPressMode, breaksLabel, onPressBreaks }: Props) {
  const c = useUI();
  return (
    <Card>
      <View style={styles.name}>
        <Txt t="body15">Name</Txt>
        <TextInput
          style={[styles.input, { color: c.muted }]}
          placeholder="Optional"
          placeholderTextColor={c.muted}
          selectionColor={c.primary}
          keyboardAppearance={c.night ? 'dark' : 'light'}
          maxFontSizeMultiplier={1.3}
          value={name}
          onChangeText={onChangeName}
          maxLength={100}
          returnKeyType="done"
          accessibilityLabel="Session name"
        />
      </View>
      <SettingRow tall label="Focus mode" value={modeLabel} onPress={() => { hSelection(); onPressMode(); }} />
      <SettingRow tall label="Breaks" value={breaksLabel} onPress={() => { hSelection(); onPressBreaks(); }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  name:  { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 16 },
  input: { flex: 1, height: 44, padding: 0, fontFamily: fonts.regular, fontSize: 14, textAlign: 'right' },
});
