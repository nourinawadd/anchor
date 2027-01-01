// Recall Cards stats (docs/gamification.md §3): cards created, remembered and
// recall accuracy, with the accuracy of the last 8 weeks. Opens from Analytics.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Stats, Txt } from '../../ui';
import { accuracyText, type RecallStats } from '../../utils/recall';
import { dayMonth } from '../../utils/dates';
import Bars from '../Bars';
import BottomSheet from '../BottomSheet';
import { MessageCard } from '../PlanCard';

const FULL = 110;   // the height of 100%

/** `stats` null: not loaded. */
export default function RecallStatsSheet({ visible, onClose, stats, onRetry }: {
  visible: boolean; onClose: () => void; stats: RecallStats | null; onRetry: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Recall Cards">
      {stats ? (
        <>
          <Stats items={[
            { value: String(stats.created), label: 'Created' },
            { value: String(stats.remembered), label: 'Remembered' },
            { value: accuracyText(stats.accuracy), label: 'Accuracy' },
          ]} />
          {stats.created === 0 && (
            <Txt t="body14" tone="muted">Finish a Study session and save one thing you learned to make your first card.</Txt>
          )}
          {stats.accuracyByWeek.some(w => w.accuracy !== null) && <AccuracyChart weeks={stats.accuracyByWeek} />}
        </>
      ) : (
        <MessageCard onPress={onRetry}>Couldn't load your Recall Cards. Tap to try again.</MessageCard>
      )}
    </BottomSheet>
  );
}

/** One bar per week on a fixed 0–100% scale. A week with no answers has no bar. */
function AccuracyChart({ weeks }: { weeks: RecallStats['accuracyByWeek'] }) {
  return (
    <Card style={st.card}>
      <Txt t="label13" style={st.title}>Accuracy by week, in %</Txt>
      <Bars
        height={128}
        width={22}
        corner={8}
        bars={weeks.map(w => ({
          value: w.accuracy,
          height: ((w.accuracy ?? 0) / 100) * FULL,
          says: `Week of ${dayMonth(w.weekStart)}: ${w.accuracy === null ? 'no answers' : `${w.accuracy}%, ${w.gotIt} of ${w.answers}`}`,
        }))}
      />
      <View style={st.axis}>
        <Txt t="tiny12" tone="muted">{dayMonth(weeks[0].weekStart)}</Txt>
        <Txt t="tiny12" tone="muted">This week</Txt>
      </View>
    </Card>
  );
}

const st = StyleSheet.create({
  card:  { paddingTop: 13, paddingHorizontal: 16, paddingBottom: 12 },
  title: { marginBottom: 8 },
  axis:  { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 5 },
});
