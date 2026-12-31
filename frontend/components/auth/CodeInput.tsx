// frontend/components/auth/CodeInput.tsx
// The six-digit code: one invisible input lies over six boxes, so pasting and
// the iPhone's code suggestion work as in any other field. And the "Resend
// code" line under it.
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { LinkButton, radius, Txt, useUI } from '../../ui';
import { FieldError } from './AuthPage';

export const CODE_LENGTH = 6;
const BOXES = Array.from({ length: CODE_LENGTH }, (_, i) => i);

export function CodeInput({ value, onChange, error }: { value: string; onChange: (code: string) => void; error?: string }) {
  const c = useUI();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.column}>
      <Txt t="label13">Verification code</Txt>
      <View>
        <View style={styles.boxes} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {BOXES.map(i => (
            <View
              key={i}
              style={[
                styles.box,
                { borderColor: error ? c.danger : c.line, backgroundColor: c.solid },
                focused && i === value.length && { boxShadow: `0px 0px 0px 3px ${c.focusRing}` },
              ]}
            >
              <Txt t="sheet22">{value[i] ?? ''}</Txt>
            </View>
          ))}
        </View>
        {/* No maxLength: a pasted "123 456" would lose its last digit. */}
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={t => onChange(t.replace(/[^0-9]/g, '').slice(0, CODE_LENGTH))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          keyboardAppearance={c.night ? 'dark' : 'light'}
          selectionColor="transparent"
          caretHidden
          autoFocus
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel="Verification code"
        />
      </View>
      <FieldError text={error} />
    </View>
  );
}

/** Counts down, then becomes a link. */
export function ResendCode({ cooldown, onPress, disabled }: { cooldown: number; onPress: () => void; disabled?: boolean }) {
  return (
    <View style={styles.resend}>
      {cooldown > 0
        ? <Txt t="small13" tone="muted" center>{`Resend code in ${cooldown}s`}</Txt>
        : <LinkButton label="Resend code" onPress={onPress} disabled={disabled} />}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: 6 },
  boxes:  { flexDirection: 'row', gap: 8 },
  box:    { flex: 1, height: 54, borderWidth: 1, borderRadius: radius.field, alignItems: 'center', justifyContent: 'center' },
  // The text is tiny as well as invisible, so a tap anywhere puts the cursor after the last digit.
  input:  { ...StyleSheet.absoluteFillObject, padding: 0, fontSize: 1, color: 'transparent', backgroundColor: 'transparent' },
  resend: { alignItems: 'center' },
});
