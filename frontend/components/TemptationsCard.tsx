// Temptations Resisted stats (docs/gamification.md §2): the lifetime total on
// this phone and, with `week`, the most-attempted apps of the past 7 days.
import React from 'react';
import { Text, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Card from './Card';
import BlockedAppRows, { canListApps } from './BlockedAppRows';
import { ui } from '../constants/theme';
import { topApps, type TemptationState } from '../utils/temptations';

export default function TemptationsCard({ state, week = false, style }: {
  state: TemptationState; week?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const top = week ? topApps(state, Date.now()) : [];
  return (
    <Card style={style} padding={ui.space.l5}>
      <Text style={s.caps}>TEMPTATIONS RESISTED</Text>
      <Text style={s.total}>{state.lifetime}</Text>
      <Text style={s.note}>
        {state.lifetime === 0
          ? 'Counted when you finish a session that blocks apps.'
          : 'Times you reached for a blocked app and stayed anchored.'}
      </Text>
      {canListApps(top) && (
        <>
          <Text style={[s.caps, s.week]}>REACHED FOR MOST THIS WEEK</Text>
          <BlockedAppRows apps={top} style={{ marginTop: ui.space.md }} />
        </>
      )}
      <Text style={s.private}>Kept only on this phone.</Text>
    </Card>
  );
}

const C = ui.color;
const s = StyleSheet.create({
  caps:    { ...ui.type.capsLabel, color: C.textMuted },
  total:   { ...ui.type.display, color: C.ink, marginTop: ui.space.md },
  note:    { ...ui.type.bodySm, color: C.textMuted, marginTop: ui.space.xxs },
  week:    { marginTop: ui.space.l5 },
  private: { ...ui.type.caption, color: C.textMuted, marginTop: ui.space.xl },
});
