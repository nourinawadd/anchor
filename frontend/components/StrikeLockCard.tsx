// Shown while a Hard strike still blocks the apps: until when, and the way out
// with the NFC tag. Renders nothing the rest of the time.
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleProp, StyleSheet, Text, ViewStyle } from 'react-native';
import Card from './Card';
import { GlassButton } from './Glass';
import { colors, fontSize, radii, spacing } from '../constants/theme';
import { clockTime } from '../utils/hardLock';
import { getStrikeLockEnd, unlockStrikeWithTag } from '../utils/strikeLock';
import type { NavProps } from '../App';

export default function StrikeLockCard({ nav, style }: { nav: NavProps; style?: StyleProp<ViewStyle> }) {
  const [endsAtMs, setEndsAtMs] = useState<number | null>(null);
  const refresh = useCallback(() => { getStrikeLockEnd().then(setEndsAtMs); }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);

  // Goes away by itself at the planned end.
  useEffect(() => {
    if (endsAtMs === null) return;
    const t = setTimeout(refresh, Math.max(0, endsAtMs - Date.now()) + 1000);
    return () => clearTimeout(t);
  }, [endsAtMs, refresh]);

  if (endsAtMs === null) return null;

  const unlock = async () => {
    if (nav.userTags.length === 0) nav.refreshTags();   // not loaded (the app opened offline)
    await unlockStrikeWithTag(nav.userTags.map(t => t.tagId.uid));
    refresh();
  };

  return (
    <Card style={style} padding={18}>
      <Text style={styles.title}>Apps blocked until {clockTime(endsAtMs)}</Text>
      <Text style={styles.sub}>Your last Hard session ended with a strike. Scan your NFC tag to unblock them now. The strike stays.</Text>
      <GlassButton style={styles.btn} onPress={unlock} activeOpacity={0.85}>
        <Text style={styles.btnText}>Unblock with NFC tag</Text>
      </GlassButton>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.md, fontWeight: '700', color: colors.ink },
  sub:   { fontSize: fontSize.sm, color: colors.muted, marginTop: spacing.xs },
  btn: {
    backgroundColor: colors.ink, borderRadius: radii.lg,
    paddingVertical: spacing.md, alignItems: 'center', marginTop: spacing.md,
  },
  btnText: { color: colors.white, fontSize: fontSize.md, fontWeight: '700' },
});
