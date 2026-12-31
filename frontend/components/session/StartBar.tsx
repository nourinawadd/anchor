// The Start button pinned under New Session's content.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, GUTTER, LinkButton, type IconName } from '../../ui';

type Props = {
  label: string;
  icon?: IconName;
  onStart: () => void;
  disabled?: boolean;
  /** Shows "Add an NFC tag" under the button. */
  onAddTag?: () => void;
  sidePadding: number;
};

export default function StartBar({ label, icon, onStart, disabled, onAddTag, sidePadding }: Props) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingHorizontal: GUTTER + sidePadding, paddingBottom: Math.max(20, bottom) }]}>
      <Button label={label} icon={icon} onPress={onStart} disabled={disabled} />
      {onAddTag && <View style={styles.link}><LinkButton label="Add an NFC tag" onPress={onAddTag} /></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  bar:  { paddingTop: 12, gap: 10 },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
