import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GUTTER, Icon, Txt, lift, radius, useUI, type IconName } from '../ui';
import { useResponsive } from '../utils/responsive';

/** What the live session reports to App for the pill. Sent only on changes. */
export type LiveSessionInfo = {
  name: string;
  label: 'Focus' | 'Break' | 'Paused' | 'Starting…' | 'Complete';
  /** Wall-clock end of the current countdown while it's ticking; null when frozen. */
  endsAtMs: number | null;
  /** Shown while frozen (paused / complete / starting). */
  frozenSecs: number;
};

function fmt(secs: number) {
  const s = Math.max(0, Math.round(secs));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Floating "session in progress" pill shown on other screens while a session
 * runs in the background. Ticks itself from endsAtMs, so the session doesn't
 * have to report every second. Tapping returns to the session.
 */
export default function SessionPill({ info, onPress, aboveBar, besideAssistant }: {
  info: LiveSessionInfo | null;
  onPress: () => void;
  /** The bottom bar is showing: sit above its Start button. */
  aboveBar: boolean;
  /** Leave room at the right for the assistant button. */
  besideAssistant: boolean;
}) {
  const c = useUI();
  const insets = useSafeAreaInsets();
  const side = GUTTER + useResponsive().sidePadding;
  const [, setTick] = useState(0);
  const ticking = info?.endsAtMs != null;

  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [ticking]);

  const secs = info?.endsAtMs != null
    ? (info.endsAtMs - Date.now()) / 1000
    : info?.frozenSecs ?? 0;
  const label = info?.label ?? 'Focus';
  const icon: IconName = label === 'Break' ? 'cup'
    : label === 'Paused' ? 'pause'
    : label === 'Complete' ? 'check'
    : 'anchor';

  return (
    <Pressable
      style={({ pressed }) => [styles.pill, {
        left: side, right: besideAssistant ? side - GUTTER + 112 : side,
        bottom: aboveBar ? 122 : insets.bottom + 8,
        borderColor: c.line, backgroundColor: c.sheet, boxShadow: lift(c), opacity: pressed ? 0.8 : 1,
      }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Return to session ${info?.name ?? ''}`}
    >
      <Icon name={icon} size={18} />
      <View style={styles.text}>
        <Txt t="strong14" numberOfLines={1}>{info?.name ?? 'Session in progress'}</Txt>
        <Txt t="tiny12" tone="muted" numberOfLines={1}>{label}</Txt>
      </View>
      <Txt t="number18" style={styles.time}>{fmt(secs)}</Txt>
      <Icon name="next" size={16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute', height: 48, borderWidth: 1, borderRadius: radius.pill,
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16,
  },
  text: { flex: 1, minWidth: 0 },
  time: { fontVariant: ['tabular-nums'] },
});
