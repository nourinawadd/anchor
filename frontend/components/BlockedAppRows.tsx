// Blocked apps with their counts. iOS never tells Anchor which app it is: a
// native label draws the icon and name itself from an opaque token. A build
// without that label shows no rows.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { BlockedTargetLabel } from 'anchor-screen-time';
import { ui } from '../constants/theme';
import type { AppCount } from '../utils/temptations';

/** Whether there is anything to list: a build with the label, and a known app. */
export const canListApps = (apps: AppCount[]) => !!BlockedTargetLabel && apps.some(a => a.key);

export default function BlockedAppRows({ apps }: { apps: AppCount[] }) {
  const Label = BlockedTargetLabel;
  if (!Label || !canListApps(apps)) return null;
  return (
    <View style={s.list}>
      {apps.map(a => (
        <View key={a.key || 'other'} style={s.row}>
          {a.key ? <Label target={a.key} style={s.label} /> : <Text style={[s.label, s.other]}>Other blocked apps</Text>}
          <Text style={s.count} accessibilityLabel={a.count === 1 ? '1 time' : `${a.count} times`}>{a.count}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  list:  { marginTop: ui.space.md },
  row:   { flexDirection: 'row', alignItems: 'center', minHeight: 36, gap: ui.space.xl },
  label: { flex: 1, height: 28 },
  other: { ...ui.type.body, lineHeight: 28, color: ui.color.textMuted },
  count: { ...ui.type.itemTitle, color: ui.color.ink },
});
