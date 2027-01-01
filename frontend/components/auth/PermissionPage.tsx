// frontend/components/auth/PermissionPage.tsx
// The page shown before iOS asks for a permission: a card with the sea and a
// sticker, why Anchor wants it, and the two buttons.
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsive } from '../../utils/responsive';
import { Button, Card, GUTTER, Note, radius, Stars, Txt, Water, type Star } from '../../ui';

const STICKER = 146;

type Props = {
  stars: Star[];
  sticker: (size: number) => React.ReactNode;
  title: string;
  body: string;
  detail: string;
  /** Shown once iOS has said no; then "Continue" is the only button. */
  deniedNote: string;
  denied: boolean;
  busy: boolean;
  action: string;
  onAction: () => void;
  onFinish: () => void;
};

export default function PermissionPage({
  stars, sticker, title, body, detail, deniedNote, denied, busy, action, onAction, onFinish,
}: Props) {
  const { sidePadding } = useResponsive();
  const { top, bottom } = useSafeAreaInsets();
  const side = GUTTER + sidePadding;
  return (
    <View style={styles.flex}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ paddingTop: top + 25, paddingHorizontal: side, paddingBottom: 20 }}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
      >
        <Card style={styles.card}>
          <Stars at={stars} />
          <View style={styles.scene}>
            <Water tall={78} style={styles.water} />
            <View style={styles.sticker}>{sticker(STICKER)}</View>
          </View>
        </Card>
        <View style={styles.texts}>
          <Txt t="title30" accessibilityRole="header" style={styles.title}>{title}</Txt>
          <Txt t="body15" style={styles.body}>{body}</Txt>
          <Txt t="body14" tone="muted" style={styles.detail}>{detail}</Txt>
          {denied && <View style={styles.note}><Note icon="info">{deniedNote}</Note></View>}
        </View>
      </ScrollView>

      <View style={[styles.buttons, { paddingHorizontal: side, paddingBottom: Math.max(20, bottom - 10) }]}>
        {denied ? (
          <Button label="Continue" onPress={onFinish} />
        ) : (
          <>
            <Button label={busy ? 'Waiting for iOS…' : action} onPress={onAction} disabled={busy} />
            <Pressable
              onPress={onFinish}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [styles.later, { opacity: busy ? 0.45 : pressed ? 0.8 : 1 }]}
            >
              <Txt t="body15">Maybe later</Txt>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex:    { flex: 1 },
  card:    { borderRadius: radius.dialog },
  scene:   { height: 232 },
  water:   { position: 'absolute', left: 0, bottom: 0 },
  sticker: { position: 'absolute', left: '50%', marginLeft: -STICKER / 2, bottom: 36, width: STICKER, height: STICKER },
  texts:   { paddingTop: 28, paddingHorizontal: 4 },
  title:   { lineHeight: 36 },
  body:    { lineHeight: 22, marginTop: 14 },
  detail:  { lineHeight: 20, marginTop: 14 },
  note:    { marginTop: 14 },
  buttons: { gap: 10, paddingTop: 10 },
  later:   { height: 44, alignItems: 'center', justifyContent: 'center' },
});
