// Recall Cards stats (docs/gamification.md §3): cards created, remembered and
// recall accuracy. With `chart`, also accuracy over the last 8 weeks.
import React from 'react';
import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Card from '../Card';
import { ui } from '../../constants/theme';
import { accuracyText, type RecallStats } from '../../utils/recall';
import { dayMonth } from '../../utils/dates';

const PLOT_H = 72;

export default function RecallStatsCard({ stats, chart = false, style }: {
  stats: RecallStats; chart?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card style={style} padding={ui.space.l5}>
      <Text style={s.caps}>RECALL CARDS</Text>
      <View style={s.row}>
        <Stat value={String(stats.created)} label="Created" />
        <Stat value={String(stats.remembered)} label="Remembered" />
        <Stat value={accuracyText(stats.accuracy)} label="Accuracy" />
      </View>
      {stats.created === 0 && (
        <Text style={s.note}>Finish a Study session and save one thing you learned to make your first card.</Text>
      )}
      {chart && stats.accuracyByWeek.some(w => w.accuracy !== null) && <AccuracyChart weeks={stats.accuracyByWeek} />}
    </Card>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.stat} accessible accessibilityLabel={`${label}: ${value === '—' ? 'no answers yet' : value}`}>
      <Text style={s.value}>{value}</Text>
      <Text style={s.label}>{label}</Text>
    </View>
  );
}

/** One bar per week on a fixed 0–100% scale. A week with no answers has no bar. */
function AccuracyChart({ weeks }: { weeks: RecallStats['accuracyByWeek'] }) {
  return (
    <View style={s.chart}>
      <Text style={s.label}>Accuracy by week</Text>
      <View style={s.plot}>
        {weeks.map(w => (
          <View
            key={w.weekStart}
            style={s.col}
            accessible
            accessibilityLabel={`Week of ${dayMonth(w.weekStart)}: ${w.accuracy === null ? 'no answers' : `${w.accuracy}%, ${w.gotIt} of ${w.answers}`}`}
          >
            {w.accuracy !== null && (
              <>
                <Text style={s.barValue} numberOfLines={1} maxFontSizeMultiplier={1.2}>{w.accuracy}%</Text>
                <View style={[s.bar, { height: Math.max(2, (w.accuracy / 100) * PLOT_H) }]} />
              </>
            )}
          </View>
        ))}
      </View>
      <View style={s.axis}>
        <Text style={s.label}>{weeks.length ? dayMonth(weeks[0].weekStart) : ''}</Text>
        <Text style={s.label}>This week</Text>
      </View>
    </View>
  );
}

const C = ui.color;
const s = StyleSheet.create({
  caps:  { ...ui.type.capsLabel, color: C.textMuted, marginBottom: ui.space.xl },
  row:   { flexDirection: 'row' },
  stat:  { flex: 1 },
  value: { ...ui.type.stat, color: C.ink },
  label: { ...ui.type.caption, color: C.textMuted, marginTop: ui.space.xxs },
  note:  { ...ui.type.bodySm, color: C.textMuted, marginTop: ui.space.xl },
  chart: { marginTop: ui.space.l5 },
  plot:  {
    flexDirection: 'row', height: PLOT_H + 20, marginTop: ui.space.md,
    borderBottomWidth: 1, borderBottomColor: C.border,
  },
  col:      { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  bar:      { width: 18, backgroundColor: C.inkStrong, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barValue: { fontSize: 11, color: C.textMuted, marginBottom: 2 },
  axis:     { flexDirection: 'row', justifyContent: 'space-between' },
});
