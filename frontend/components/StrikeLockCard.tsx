// Shown while a Hard strike still blocks the apps: until when, and the way out
// with the NFC tag. Renders nothing the rest of the time.
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Button, Card, Txt } from '../ui';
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
    <Card style={style}>
      <View style={styles.body}>
        <View>
          <Txt t="head17">Apps blocked until {clockTime(endsAtMs)}</Txt>
          <Txt t="small13" tone="muted" style={styles.sub}>{'Scan your NFC tag to unblock them now.\nThe strike stays.'}</Txt>
        </View>
        <Button kind="secondary" height={44} icon="anchor" label="Unblock with NFC tag" onPress={unlock} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  sub:  { marginTop: 2 },
});
