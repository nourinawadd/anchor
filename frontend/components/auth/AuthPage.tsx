// frontend/components/auth/AuthPage.tsx
// The parts every sign-in screen shares: the scrolling page with the logo, title
// and sentence, the card around the form, a field with its error, and the line
// under the card.
import React from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsive } from '../../utils/responsive';
import { Card, Field, GUTTER, Picture, Txt } from '../../ui';

const LOGO = 54.8;
const STICKER = 82;

type HeadProps = {
  title: string;
  sub: string;
  /** Drawn at the right of the logo. Gets its size. */
  sticker?: (size: number) => React.ReactNode;
};

/** Logo and name, then the title and one sentence. */
export function AuthHead({ title, sub, sticker }: HeadProps) {
  return (
    <View>
      {sticker && <View style={styles.sticker}>{sticker(STICKER)}</View>}
      <View style={styles.brand}>
        {/* The file is a little taller than wide. */}
        <Picture name="logo-small" size={LOGO} style={{ height: LOGO * 123 / 112 }} />
        <Txt t="auth27">Anchor</Txt>
      </View>
      <Txt t="title30" accessibilityRole="header" style={styles.title}>{title}</Txt>
      <Txt t="body14" tone="muted" style={styles.sub}>{sub}</Txt>
    </View>
  );
}

/** Scrolls when the phone is small or the keyboard is open, so the main button can always be reached. */
export function AuthPage({ children, ...head }: HeadProps & { children: React.ReactNode }) {
  const { sidePadding } = useResponsive();
  const { top, bottom } = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: top + 17,
          paddingHorizontal: GUTTER + sidePadding,
          paddingBottom: Math.max(20, bottom),
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <AuthHead {...head} />
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** The card around a form. */
export function AuthCard({ children }: { children: React.ReactNode }) {
  return <Card><View style={styles.form}>{children}</View></Card>;
}

/** An input with the reason it was refused under it. */
export function AuthField({ error, ...rest }: Omit<TextInputProps, 'style'> & { label: string; error?: string }) {
  return (
    <View style={styles.field}>
      <Field {...rest} error={!!error} />
      <FieldError text={error} />
    </View>
  );
}

export function FieldError({ text }: { text?: string }) {
  return text ? <Txt t="small13" tone="danger" accessibilityLiveRegion="polite">{text}</Txt> : null;
}

/** "Don't have an account? Sign up": the whole line is the button. */
export function AuthFoot({ text, link, onPress, space = 22 }: { text: string; link: string; onPress: () => void; space?: number }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={13}
      accessibilityRole="button"
      style={({ pressed }) => [styles.foot, { marginTop: space }, pressed && styles.pressed]}
    >
      <Txt t="small13" tone="muted" center>
        {text} <Txt t="label13" tone="link" style={styles.link}>{link}</Txt>
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex:    { flex: 1 },
  sticker: { position: 'absolute', right: 6, top: -2, width: STICKER, height: STICKER },
  brand:   { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title:   { marginTop: 32 },
  sub:     { lineHeight: 20, marginTop: 2, marginBottom: 24, maxWidth: 320 },
  form:    { gap: 14, padding: 16 },
  field:   { gap: 6 },
  foot:    { alignSelf: 'center' },
  link:    { textDecorationLine: 'underline' },
  pressed: { opacity: 0.8 },
});
