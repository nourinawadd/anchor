// Blocked apps with their counts. iOS never tells Anchor which app it is: a
// native label draws the icon and name itself from an opaque token. A build
// without that label shows no rows.
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlockedTargetLabel } from 'anchor-screen-time';
import { Txt, useUI } from '../ui';
import type { AppCount } from '../utils/temptations';

/** Whether there is anything to list: a build with the label, and a known app. */
export const canListApps = (apps: AppCount[]) => !!BlockedTargetLabel && apps.some(a => a.key);

export default function BlockedAppRows({ apps, style }: { apps: AppCount[]; style?: StyleProp<ViewStyle> }) {
  const c = useUI();
  const Label = BlockedTargetLabel;
  if (!Label || !canListApps(apps)) return null;
  return (
    <View style={style}>
      {apps.map(a => (
        <View key={a.key || 'other'} style={s.row}>
          {a.key
            // iOS always draws the name in dark ink, so at night it needs a light tile.
            ? <View style={[s.label, c.night && [s.tile, { backgroundColor: c.dark }]]}><Label target={a.key} style={s.native} /></View>
            : <Txt t="body14" tone="muted" style={s.label}>Other blocked apps</Txt>}
          <Txt t="number18" accessibilityLabel={a.count === 1 ? '1 time' : `${a.count} times`}>{a.count}</Txt>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row:    { flexDirection: 'row', alignItems: 'center', minHeight: 36, gap: 12 },
  label:  { flex: 1 },
  native: { height: 28 },
  tile:   { borderRadius: 8, paddingHorizontal: 8 },
});
