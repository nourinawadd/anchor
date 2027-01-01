// Focus time of a day, a week or a month (GET /analytics/summary), and three
// rows that open more: Focus health, Recall Cards and Temptations Resisted.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import { cachedFetch, peekCached } from '../api/client';
import { getRecallStats, peekRecallStats } from '../api/recall';
import Bars from '../components/Bars';
import BottomSheet from '../components/BottomSheet';
import { MessageCard } from '../components/PlanCard';
import RecallStatsSheet from '../components/recall/RecallStatsSheet';
import TemptationsSheet from '../components/TemptationsSheet';
import {
  Bottle, Card, GUTTER, Lighthouse, LinkRow, NONE, ProgressBar, Segmented, Shield, Stats, SubHeader, Txt, useUI,
} from '../ui';
import { toDateStr } from '../store/sessions';
import { clockHour } from '../utils/clock';
import { addDays, shortDay } from '../utils/dates';
import { hLight } from '../utils/haptics';
import { accuracyText } from '../utils/recall';
import { useResponsive } from '../utils/responsive';
import { useTemptations } from '../utils/temptationStore';

type Period = 'day' | 'week' | 'month';
type Sheet  = 'health' | 'recall' | 'temptations';

type SummaryResponse = {
  totalFocusMinutes: number;
  sessionsCount:     number;
  completionRate:    number;
  averageFocusScore: number;
  bestHour:          number | null;
  healthScore:       number;
  healthBreakdown:   { consistency: number; completion: number; volume: number };
  /** Completed focus by session type (absent from older servers). */
  studyFocusMinutes?: number;
  otherFocusMinutes?: number;
  barData:           { label: string; minutes: number }[];
};

const PERIODS: { id: Period; label: string }[] = [
  { id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' },
];
// The days the server counts in a period, today included (backend/routes/analytics.js).
const DAYS: Record<Period, number> = { day: 1, week: 7, month: 30 };
// The most each part of the health score can give.
const HEALTH_PARTS = [['Consistency', 'consistency', 40], ['Completion', 'completion', 30], ['Volume', 'volume', 30]] as const;
const TALLEST = 97;

const summaryPath = (p: Period) => `/analytics/summary?period=${p}`;

const hours = (mins: number) => String(Math.round(mins / 6) / 10);
const shortTime = (mins: number) => (mins < 60 ? `${mins} min` : `${hours(mins)} h`);

/** What stands under a bar. The server sends one letter for a day, and "4p" for an hour. */
function barLabel(period: Period, i: number, count: number, sent: string): string {
  if (period === 'day') return clockHour(i * 4);
  if (period === 'month') return sent;
  return i === count - 1 ? 'Today' : shortDay(addDays(toDateStr(new Date()), i - count + 1)).slice(0, 3);
}

export default function AnalyticsScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();

  const [period,  setPeriod]  = useState<Period>('week');
  // Last result shows at once (api/client cache, bars already full); the effect refreshes it.
  const [summary, setSummary] = useState<SummaryResponse | null>(() => peekCached<SummaryResponse>(summaryPath('week'), nav.token) ?? null);
  const [failed,  setFailed]  = useState(false);
  const [tries,   setTries]   = useState(0);
  const [sheet,   setSheet]   = useState<Sheet | null>(null);
  const grow = useRef(new Animated.Value(summary ? 1 : 0)).current;

  useEffect(() => {
    if (!nav.token) return;
    let alive = true;   // an answer for the period before must not replace this one
    const cached = peekCached<SummaryResponse>(summaryPath(period), nav.token);
    setSummary(cached ?? null);
    setFailed(false);
    if (cached) grow.setValue(1);
    cachedFetch<SummaryResponse>(summaryPath(period), nav.token)
      .then(data => {
        if (!alive) return;
        setSummary(data);
        if (cached) return;   // already on screen: swap the numbers in, don't replay the bars
        grow.setValue(0);
        Animated.spring(grow, { toValue: 1, friction: 6, tension: 55, useNativeDriver: false }).start();
      })
      .catch(e => { console.error(e); if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [period, nav.token, tries, grow]);

  const temptations = useTemptations(nav.token);   // null where they can't be counted

  // Lifetime, so not tied to the period.
  const [recall, setRecall] = useState(() => peekRecallStats(nav.token));
  const loadRecall = useCallback(() => {
    if (nav.token) getRecallStats(nav.token).then(r => { if (r) setRecall(r); });
  }, [nav.token]);
  useEffect(() => { loadRecall(); }, [loadRecall]);

  const data = summary && summary.sessionsCount > 0 ? summary : null;
  const show = (s: Sheet) => { hLight(); setSheet(s); };
  const close = () => setSheet(null);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: 116 + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
      >
        <SubHeader inline title="Analytics" onBack={() => { if (nav.canGoBack) nav.goBack(); else nav.reset('Profile'); }} top={top} />

        <View style={styles.column}>
          <Segmented items={PERIODS} value={period} onChange={setPeriod} />

          {summary ? <FocusCard summary={summary} period={period} grow={grow} />
            : failed ? <MessageCard onPress={() => setTries(n => n + 1)}>Couldn't load your focus time. Tap to try again.</MessageCard>
            : <Card style={styles.loading}><ActivityIndicator color={c.muted} /></Card>}

          <Stats items={[
            { value: data ? String(Math.round(data.averageFocusScore)) : NONE, label: 'Average score' },
            { value: data ? `${data.completionRate}%` : NONE, label: 'Completion' },
            { value: data && data.bestHour !== null ? clockHour(data.bestHour) : NONE, label: 'Best time' },
          ]} />

          <Card>
            <LinkRow first sticker={<Lighthouse size={40} />} title="Focus health" value={data ? `${data.healthScore}%` : NONE} onPress={() => show('health')} />
            <LinkRow sticker={<Bottle size={40} />} title="Recall accuracy" value={recall ? accuracyText(recall.accuracy) : NONE} onPress={() => { if (!recall) loadRecall(); show('recall'); }} />
            {temptations && (
              <LinkRow sticker={<Shield size={40} />} title="Temptations resisted" value={String(temptations.lifetime)} onPress={() => show('temptations')} />
            )}
          </Card>
        </View>
      </ScrollView>

      <BottomSheet visible={sheet === 'health'} onClose={close} title="Focus health">
        <View style={styles.health}>
          <Lighthouse size={84} />
          <Txt t="number48" tone={data ? 'ink' : 'muted'}>{data ? `${data.healthScore}%` : NONE}</Txt>
        </View>
        {data ? (
          <Card style={styles.parts}>
            {HEALTH_PARTS.map(([label, key, most]) => {
              const share = data.healthBreakdown[key] / most;
              const pct = `${Math.round(share * 100)}%`;
              return (
                <View key={key} style={styles.part} accessible accessibilityLabel={`${label}: ${pct}`}>
                  <Txt t="body14" numberOfLines={1} adjustsFontSizeToFit style={styles.partName}>{label}</Txt>
                  <View style={styles.grow}><ProgressBar value={share} label={label} /></View>
                  <Txt t="body14" tone="muted" numberOfLines={1} style={styles.partValue}>{pct}</Txt>
                </View>
              );
            })}
          </Card>
        ) : (
          <Txt t="body14" tone="muted">Complete sessions to build your health score</Txt>
        )}
      </BottomSheet>

      <RecallStatsSheet visible={sheet === 'recall'} onClose={close} stats={recall} onRetry={loadRecall} />
      {temptations && <TemptationsSheet visible={sheet === 'temptations'} onClose={close} state={temptations} />}
    </View>
  );
}

/** The total, a bar for each part of the period, and Study next to Other. */
function FocusCard({ summary, period, grow }: { summary: SummaryResponse; period: Period; grow: Animated.Value }) {
  const c = useUI();
  const { totalFocusMinutes: total, sessionsCount: count, barData } = summary;
  const most = Math.max(...barData.map(b => b.minutes), 1);
  const inMinutes = total > 0 && total < 60;
  const labels = barData.map((b, i) => barLabel(period, i, barData.length, b.label));
  const isToday = (i: number) => period === 'week' && i === barData.length - 1;

  // Sessions from before the choice existed are in neither.
  const study = summary.studyFocusMinutes ?? 0, other = summary.otherFocusMinutes ?? 0;

  return (
    <Card style={styles.focus}>
      <View style={styles.total}>
        <View style={styles.totalTime}>
          <Txt t="number40">{inMinutes ? total : hours(total)}</Txt>
          <Txt t="number18" style={styles.unit}>{inMinutes ? 'min' : hours(total) === '1' ? 'hour' : 'hours'}</Txt>
        </View>
        <Txt t="small13" tone="muted" style={styles.sessions}>
          {count === 0 ? 'No sessions yet'
            : `${count} ${count === 1 ? 'session' : 'sessions'}${period === 'day' ? '' : `, ${Math.round(total / DAYS[period])} min a day`}`}
        </Txt>
      </View>

      <View>
        <Bars
          height={120}
          width={26}
          corner={9}
          grow={grow}
          bars={barData.map((b, i) => ({
            value: count === 0 ? null : b.minutes,
            height: (b.minutes / most) * TALLEST,
            says: `${labels[i]}: ${b.minutes} min`,
          }))}
        />
        <View style={styles.labels} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {labels.map((l, i) => (
            <Txt key={i} t={isToday(i) ? 'tab12' : 'tiny12'} tone={isToday(i) ? 'ink' : 'muted'} center numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.label}>{l}</Txt>
          ))}
        </View>
      </View>

      {study + other > 0 && (
        <View accessible accessibilityLabel={`Study ${shortTime(study)}, other ${shortTime(other)}`}>
          <View style={[styles.split, { borderColor: c.line }]}>
            {study > 0 && <View style={{ flex: study, backgroundColor: c.water, borderRightWidth: other > 0 ? 1 : 0, borderRightColor: c.line }} />}
            {other > 0 && <View style={{ flex: other, backgroundColor: c.subject.urchin.tile }} />}
          </View>
          <View style={styles.keys}>
            {([['Study', study, c.water], ['Other', other, c.subject.urchin.tile]] as const).map(([name, mins, color]) => (
              <View key={name} style={styles.key}>
                <View style={[styles.dot, { borderColor: c.line, backgroundColor: color }]} />
                <Txt t="small13">{name}</Txt>
                <Txt t="small13" tone="muted">{shortTime(mins)}</Txt>
              </View>
            ))}
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  grow:    { flex: 1, minWidth: 0 },
  column:  { paddingTop: 14, paddingHorizontal: GUTTER, gap: 12 },
  loading: { height: 273, alignItems: 'center', justifyContent: 'center' },   // as tall as the card it becomes

  focus:     { paddingTop: 13, paddingHorizontal: 16, paddingBottom: 14, gap: 10 },
  total:     { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: 12 },
  totalTime: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  unit:      { fontSize: 16, lineHeight: 22 },
  sessions:  { paddingBottom: 5 },
  labels:    { flexDirection: 'row', paddingTop: 5 },
  label:     { flex: 1, lineHeight: 16 },
  split:     { flexDirection: 'row', height: 14, borderWidth: 1, borderRadius: 999, overflow: 'hidden' },
  keys:      { flexDirection: 'row', gap: 18, paddingTop: 7 },
  key:       { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot:       { width: 11, height: 11, borderWidth: 1, borderRadius: 6 },

  health:    { flexDirection: 'row', alignItems: 'center', gap: 14 },
  parts:     { paddingVertical: 10, paddingHorizontal: 16 },
  part:      { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34 },
  partName:  { width: 96 },
  partValue: { minWidth: 40, textAlign: 'right' },
});
