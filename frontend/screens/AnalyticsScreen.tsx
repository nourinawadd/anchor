import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, Platform, Animated } from 'react-native';
import HeaderLeft from '../components/HeaderLeft';
import { NavProps } from '../App';
import Card from '../components/Card';
import { colors, fontSize, spacing, radii } from '../constants/theme';
import { TAB_BAR_SPACE } from '../ui';
import { useResponsive } from '../utils/responsive';
import { cachedFetch, peekCached } from '../api/client';
import { GlassButton } from '../components/Glass';
import TemptationsCard from '../components/TemptationsCard';
import { useTemptations } from '../utils/temptationStore';
import RecallStatsCard from '../components/recall/RecallStatsCard';
import { getRecallStats, peekRecallStats } from '../api/recall';
import { unitWord, type FocusStreak } from '../utils/streak';

type FilterType = 'Day' | 'Week' | 'Month';
type BarItem    = { label: string; minutes: number };

type SummaryResponse = {
  period:            string;
  totalFocusMinutes: number;
  sessionsCount:     number;
  completedCount:    number;
  abandonedCount:    number;
  completionRate:    number;
  averageFocusScore: number;
  bestHour:          number | null;
  healthScore:       number;
  healthBreakdown:   { consistency: number; completion: number; volume: number };
  currentStreak:     number;
  longestStreak:     number;
  /** The Focus Streak (absent from older servers). Gives the unit: days or weeks. */
  focusStreak?:      FocusStreak;
  /** Completed focus by session type (absent from older servers). */
  studyFocusMinutes?: number;
  otherFocusMinutes?: number;
  barData:           BarItem[];
};

const FILTERS: FilterType[] = ['Day', 'Week', 'Month'];
const MAX_BAR_H = 80;

function fmtHours(mins: number): string {
  if (mins === 0) return '0 min';
  if (mins < 60)  return `${mins} min`;
  return `${(mins / 60).toFixed(1)} hrs`;
}

function fmtHour(h: number | null): string {
  if (h === null) return '—';
  if (h === 0)    return '12 AM';
  if (h === 12)   return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

// One number with its label; '—' (no data) is shown muted.
function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card padding={spacing.lg} style={[s.card, s.tile]}>
      <Text style={s.cardLabel} numberOfLines={1}>{label}</Text>
      <Text style={[s.tileNum, value === '—' && { color: colors.mutedLight }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
    </Card>
  );
}

function BarChart({ data, maxMins, progress }: {
  data: BarItem[]; maxMins: number; progress: Animated.Value;
}) {
  // Dashed average line height (mean of the period's bars).
  const avg  = data.length ? data.reduce((sum, b) => sum + b.minutes, 0) / data.length : 0;
  const avgH = maxMins > 0 ? (avg / maxMins) * MAX_BAR_H : 0;
  return (
    <View style={bc.wrap}>
      {/* Day labels on top */}
      <View style={bc.labels}>
        {data.map((item, i) => (
          <Text key={i} style={bc.lbl}>{item.label}</Text>
        ))}
      </View>

      {/* Plot: dashed gridlines + bars over a solid baseline */}
      <View style={bc.plot}>
        {avg > 0 && <View style={[bc.avgLine, { bottom: avgH }]} />}
        {data.map((item, i) => {
          const targetH = maxMins > 0 ? (item.minutes / maxMins) * MAX_BAR_H : 0;
          const animH   = progress.interpolate({ inputRange: [0, 1], outputRange: [0, targetH] });
          return (
            <View key={i} style={bc.col}>
              <View style={bc.grid} />
              <Animated.View style={[bc.bar, { height: animH }]} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default function AnalyticsScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const initial = nav.user.name.charAt(0).toUpperCase();

  const [filter,  setFilter]  = useState<FilterType>('Week');
  const summaryPath = (f: FilterType) => `/analytics/summary?period=${f.toLowerCase()}`;
  // Last result shows at once (api/client cache, bars already full); the effect refreshes it.
  const [summary, setSummary] = useState<SummaryResponse | null>(() => peekCached<SummaryResponse>(summaryPath('Week'), nav.token) ?? null);
  const progressAnim = useRef(new Animated.Value(summary ? 1 : 0)).current;

  useEffect(() => {
    if (!nav.token) return;
    const cached = peekCached<SummaryResponse>(summaryPath(filter), nav.token);
    setSummary(cached ?? null);
    if (cached) progressAnim.setValue(1);
    cachedFetch<SummaryResponse>(summaryPath(filter), nav.token)
      .then(data => {
        setSummary(data);
        if (cached) return;   // already on screen: swap the numbers in, don't replay the bars
        progressAnim.setValue(0);
        Animated.spring(progressAnim, {
          toValue: 1, friction: 6, tension: 55, useNativeDriver: false,
        }).start();
      })
      .catch(console.error);
  }, [filter, nav.token]);

  const temptations = useTemptations(nav.token);   // null where they can't be counted

  // Lifetime, so not tied to the period filter. Hidden until loaded.
  const [recall, setRecall] = useState(() => peekRecallStats(nav.token));
  useEffect(() => {
    if (!nav.token) return;
    getRecallStats(nav.token).then(r => { if (r) setRecall(r); });
  }, [nav.token]);

  const barData    = summary?.barData ?? [];
  const maxMins    = Math.max(...barData.map(b => b.minutes), 1);
  const hasData    = (summary?.sessionsCount ?? 0) > 0;
  const focusMins  = summary?.totalFocusMinutes ?? 0;
  const compRate   = summary?.completionRate    ?? 0;
  const bestTime   = fmtHour(summary?.bestHour ?? null);
  const health     = summary?.healthScore       ?? 0;
  const breakdown  = summary?.healthBreakdown   ?? { consistency: 0, completion: 0, volume: 0 };
  const longest    = summary?.longestStreak     ?? 0;

  const periodLabel = filter === 'Day' ? 'today' : filter === 'Week' ? 'this week' : 'this month';
  const chartTitle  = filter === 'Day' ? 'Daily'  : filter === 'Week' ? 'Weekly'    : 'Monthly';

  return (
    <View style={s.screen}>

      <View style={s.header}>
        <HeaderLeft nav={nav} style={s.menuBtn} size={24} color={colors.ink} />
        <Text style={s.title}>Analytics</Text>
        <View style={s.avatar}>
          <Text style={s.avatarText}>{initial}</Text>
        </View>
      </View>

      <View style={s.filterWrap}>
        {FILTERS.map(f => (
          <GlassButton
            key={f}
            style={[s.filterBtn, filter === f && s.filterBtnOn]}
            onPress={() => setFilter(f)}
            activeOpacity={0.75}
          >
            <Text style={[s.filterTxt, filter === f && s.filterTxtOn]}>{f}</Text>
          </GlassButton>
        ))}
      </View>

      <ScrollView contentContainerStyle={[s.container, { paddingHorizontal: spacing.xl + sidePadding, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }]} showsVerticalScrollIndicator={false}>

        {/* The selected period at a glance */}
        <View style={s.row}>
          <Tile label="Sessions"   value={summary ? String(summary.sessionsCount) : '—'} sub={periodLabel} />
          <Tile label="Focus time" value={summary ? fmtHours(focusMins) : '—'}           sub={periodLabel} />
          <Tile label="Avg score"  value={hasData ? String(Math.round(summary!.averageFocusScore)) : '—'} sub="per session" />
        </View>

        {/* Study and other focus time. Sessions from before the choice existed are in neither. */}
        {summary?.studyFocusMinutes !== undefined && summary.otherFocusMinutes !== undefined && (
          <View style={s.row}>
            <Tile label="Study" value={fmtHours(summary.studyFocusMinutes)} sub={periodLabel} />
            <Tile label="Other" value={fmtHours(summary.otherFocusMinutes)} sub={periodLabel} />
          </View>
        )}

        {/* Bar chart (its totals are the tiles above) */}
        <Card padding={spacing.xl} style={s.card}>
          <Text style={s.cardLabel}>{chartTitle} Focus</Text>
          {!hasData && <Text style={s.emptyVal}>{summary === null ? 'Loading…' : 'No sessions yet'}</Text>}
          <Text style={s.sub}>{periodLabel}</Text>
          <BarChart data={barData} maxMins={maxMins} progress={progressAnim} />
        </Card>

        <View style={s.row}>
          <Tile label="Completion" value={hasData ? `${compRate}%` : '—'} sub={hasData ? 'completed' : 'no data'} />
          <Tile label="Best Time"  value={bestTime} sub={bestTime === '—' ? 'complete sessions' : 'most productive'} />
          <Tile label="Longest streak" value={summary ? String(longest) : '—'} sub={unitWord(longest, summary?.focusStreak?.unit ?? 'days')} />
        </View>

        {/* Focus Health */}
        <Card padding={spacing.xl} style={s.card}>
          <Text style={s.cardLabel}>Focus Health</Text>
          {hasData ? (
            <>
              <View style={s.healthRow}>
                <Text style={s.healthNum}>{health}%</Text>
              </View>
              <View style={s.track}>
                <Animated.View
                  style={[s.fill, {
                    width: progressAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0%', `${health}%`],
                    }),
                  }]}
                />
              </View>
              <View style={s.breakRow}>
                <Text style={s.breakItem}>Consistency · {Math.round((breakdown.consistency / 40) * 100)}%</Text>
                <Text style={s.breakItem}>Completion · {Math.round((breakdown.completion / 30) * 100)}%</Text>
                <Text style={s.breakItem}>Volume · {Math.round((breakdown.volume / 30) * 100)}%</Text>
              </View>
            </>
          ) : (
            <Text style={s.emptyMsg}>Complete sessions to build your health score</Text>
          )}
        </Card>

        {temptations && <TemptationsCard state={temptations} week style={s.card} />}
        {recall && <RecallStatsCard stats={recall} chart style={s.card} />}

        <View style={{ height: 44 }} />
      </ScrollView>
    </View>
  );
}

const bc = StyleSheet.create({
  wrap:    { marginTop: spacing.lg },
  labels:  { flexDirection: 'row', marginBottom: spacing.sm },
  lbl:     { flex: 1, textAlign: 'center', fontSize: 11, color: colors.muted, fontWeight: '600' },
  plot:    {
    flexDirection: 'row', alignItems: 'flex-end', height: MAX_BAR_H,
    borderBottomWidth: 1.5, borderBottomColor: colors.border,
  },
  col:     { flex: 1, height: MAX_BAR_H, alignItems: 'center', justifyContent: 'flex-end' },
  // Vertical dashed gridline centred on each column.
  grid:    {
    position: 'absolute', top: 0, bottom: 0, left: '50%', width: 0,
    borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.border,
  },
  bar:     { width: 28, backgroundColor: colors.ink, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  // Horizontal dashed average line across the plot.
  avgLine: {
    position: 'absolute', left: 0, right: 0, height: 0,
    borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.border,
  },
});

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: Platform.OS === 'ios' ? 60 : 44,
    paddingBottom: spacing.sm,
  },
  menuBtn:    { width: 40, height: 40, justifyContent: 'center' },
  title:      { fontSize: fontSize.xl, fontWeight: '700', color: colors.ink },
  avatar:     { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.ink, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },

  filterWrap: {
    flexDirection: 'row', marginHorizontal: spacing.xl, marginBottom: spacing.md,
    backgroundColor: colors.border, borderRadius: radii.full, padding: 3,
  },
  filterBtn:    { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: radii.full },
  filterBtnOn:  { backgroundColor: colors.ink },
  filterTxt:    { fontSize: fontSize.sm, fontWeight: '600', color: colors.muted },
  filterTxtOn:  { color: colors.white },

  container: { paddingHorizontal: spacing.xl, paddingTop: spacing.xs },

  // Card surface is now the frosted glass <Card>; this keeps only the
  // radius + spacing so the glass owns the fill, border and padding.
  card: {
    borderRadius: radii.xl,
    marginBottom: spacing.md,
  },
  cardLabel:  { fontSize: fontSize.xs, fontWeight: '700', color: colors.muted, letterSpacing: 1, textTransform: 'uppercase', marginBottom: spacing.xs },
  tile:       { flex: 1 },
  tileNum:    { fontSize: 22, fontWeight: '800', color: colors.ink, marginBottom: 2 },
  emptyVal:   { fontSize: fontSize.lg, color: colors.mutedLight, fontWeight: '600', marginBottom: 2 },
  emptyMsg:   { fontSize: fontSize.sm, color: colors.mutedLight, marginTop: spacing.sm, lineHeight: 20 },
  sub:        { fontSize: fontSize.xs, color: colors.muted },

  row:  { flexDirection: 'row', gap: spacing.md },

  healthRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: spacing.md },
  healthNum: { fontSize: 48, fontWeight: '800', color: colors.ink, lineHeight: 52 },
  healthMax: { fontSize: fontSize.xl, color: colors.muted, paddingBottom: 7, marginLeft: 4 },
  track:     { height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden', marginBottom: spacing.lg },
  fill:      { height: 8, backgroundColor: colors.ink, borderRadius: 4 },

  breakRow:  { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  breakItem: { fontSize: fontSize.xs, color: colors.muted, fontWeight: '500' },
});
