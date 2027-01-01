// Temptations Resisted (docs/gamification.md §2): the lifetime total on this
// phone and the most-attempted apps of the past 7 days. Opens from Analytics.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Section, Shield, Txt } from '../ui';
import { topApps, type TemptationState } from '../utils/temptations';
import BlockedAppRows, { canListApps } from './BlockedAppRows';
import BottomSheet from './BottomSheet';

const PRIVATE = 'Kept only on this phone.';

export default function TemptationsSheet({ visible, onClose, state }: {
  visible: boolean; onClose: () => void; state: TemptationState;
}) {
  const top = topApps(state, Date.now());
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Temptations resisted">
      <View style={st.total}>
        <Shield size={76} />
        <View style={st.text}>
          <Txt t="number48">{state.lifetime}</Txt>
          <Txt t="small13" tone="muted">
            {state.lifetime === 0
              ? 'Counted when you finish a session that blocks apps.'
              : 'Times you reached for a blocked app and stayed anchored.'}
          </Txt>
        </View>
      </View>
      {canListApps(top) ? (
        <Section title="Reached for most this week" foot={PRIVATE}>
          <Card><BlockedAppRows apps={top} inCard /></Card>
        </Section>
      ) : (
        <Txt t="tiny12" tone="muted" style={st.private}>{PRIVATE}</Txt>
      )}
    </BottomSheet>
  );
}

const st = StyleSheet.create({
  total:   { flexDirection: 'row', alignItems: 'center', gap: 14 },
  text:    { flex: 1, minWidth: 0 },
  private: { paddingHorizontal: 4 },
});
