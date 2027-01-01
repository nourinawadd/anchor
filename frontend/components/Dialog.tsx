// A question or a small form in the middle of the screen, over the scrim. Moves
// up for the keyboard, and scrolls when a small phone has no room for all of it.
import React, { useRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, DialogSurface, Txt, useUI } from '../ui';
import AppModal from './AppModal';

type Props = {
  visible: boolean;
  onRequestClose?: () => void;
  /** At the top of the screen: iOS covers the lower half with its own NFC sheet. */
  atTop?: boolean;
  children: React.ReactNode;
};

export default function Dialog({ visible, onRequestClose, atTop, children }: Props) {
  const c = useUI();
  const { top, bottom } = useSafeAreaInsets();
  // While it fades out it still shows what it showed.
  const last = useRef({ atTop, children });
  if (visible) last.current = { atTop, children };
  const now = last.current;
  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose}>
      <View style={[styles.flex, { backgroundColor: c.scrim }]}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={[styles.place, now.atTop && styles.atTop, { paddingTop: top + 12, paddingBottom: bottom + 12 }]}
            alwaysBounceVertical={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.width}><DialogSurface>{now.children}</DialogSurface></View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </AppModal>
  );
}

/** The title and the sentence of a dialog. */
export function DialogText({ title, text, space = 6, small }: { title: string; text?: string; space?: number; small?: string }) {
  return (
    <View>
      <Txt t="head21" center accessibilityRole="header">{title}</Txt>
      {!!text && <Txt t="body14" tone="muted" center style={{ lineHeight: 20, marginTop: space }}>{text}</Txt>}
      {!!small && <Txt t="small13" tone="muted" center style={styles.small}>{small}</Txt>}
    </View>
  );
}

type Action = Pick<React.ComponentProps<typeof Button>, 'label' | 'onPress' | 'kind' | 'busy' | 'busyLabel' | 'disabled'>;
/** Cancel, and the button that does it. */
export function DialogButtons({ onCancel, cancelDisabled, action }: { onCancel: () => void; cancelDisabled?: boolean; action: Action }) {
  return (
    <View style={styles.pair}>
      <Button kind="secondary" label="Cancel" onPress={onCancel} disabled={cancelDisabled} style={styles.flex} />
      <Button {...action} style={styles.flex} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex:  { flex: 1 },
  place: { flexGrow: 1, justifyContent: 'center' },
  atTop: { justifyContent: 'flex-start' },
  width: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  small: { marginTop: 4 },
  pair:  { flexDirection: 'row', gap: 12 },
});
