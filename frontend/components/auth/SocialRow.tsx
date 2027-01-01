// frontend/components/auth/SocialRow.tsx
// "or continue with", and the Google and Apple buttons. Apple only where the
// phone supports it; without it Google takes the full width.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { isAppleAuthSupported } from '../../auth/social';
import { Button, Txt, useUI } from '../../ui';

type Props = {
  onPress: (provider: 'google' | 'apple') => void;
  disabled?: boolean;
  /** Room above and under the words. */
  above: number;
  below: number;
};

export default function SocialRow({ onPress, disabled, above, below }: Props) {
  const c = useUI();
  const line = <View style={[styles.line, { backgroundColor: c.hair }]} />;
  return (
    <>
      <View style={[styles.or, { paddingTop: above, paddingBottom: below }]}>
        {line}
        <Txt t="small13" tone="muted">or continue with</Txt>
        {line}
      </View>
      <View style={styles.buttons}>
        <Button
          kind="secondary" height={44} label="Google" accessibilityLabel="Continue with Google"
          onPress={() => onPress('google')} disabled={disabled} style={styles.button}
        />
        {isAppleAuthSupported && (
          <Button
            kind="secondary" height={44} label="Apple" accessibilityLabel="Continue with Apple"
            onPress={() => onPress('apple')} disabled={disabled} style={styles.button}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  or:      { flexDirection: 'row', alignItems: 'center', gap: 12 },
  line:    { flex: 1, height: 1 },
  buttons: { flexDirection: 'row', gap: 12 },
  button:  { flex: 1 },
});
