// The Start button pinned under New Session's content.
import React from 'react';
import { View, Text, TouchableOpacity, Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { GlassButton } from '../Glass';
import { colors, spacing, radii, fontSize } from '../../constants/theme';

/** The screen's main dark button. */
export function PrimaryButton({ label, onPress, disabled, style }: {
  label: string; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <GlassButton
      style={[styles.btn, disabled && styles.btnDisabled, style]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
    >
      <Text style={styles.btnText}>{label}</Text>
    </GlassButton>
  );
}

type Props = {
  label: string;
  onStart: () => void;
  disabled?: boolean;
  /** Shows "Add an NFC tag" under the button. */
  onAddTag?: () => void;
  sidePadding: number;
};

export default function StartBar({ label, onStart, disabled, onAddTag, sidePadding }: Props) {
  return (
    <View style={[styles.bar, { paddingHorizontal: spacing.xl + sidePadding }]}>
      <PrimaryButton label={label} onPress={onStart} disabled={disabled} />
      {onAddTag && (
        <TouchableOpacity style={styles.link} onPress={onAddTag} activeOpacity={0.7}>
          <Text style={styles.linkText}>Add an NFC tag</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar:         { paddingTop: spacing.md, paddingBottom: Platform.OS === 'ios' ? 34 : spacing.xxl },
  btn:         { backgroundColor: colors.ink, borderRadius: radii.lg, paddingVertical: 16, alignItems: 'center' },
  btnDisabled: { opacity: 0.6 },
  btnText:     { color: colors.white, fontSize: fontSize.lg - 1, fontWeight: '700' },
  link:        { alignItems: 'center', paddingTop: 14, paddingBottom: spacing.xs },
  linkText:    { fontSize: fontSize.md, color: colors.muted, fontWeight: '500' },
});
