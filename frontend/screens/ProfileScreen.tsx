// frontend/screens/ProfileScreen.tsx
// The Profile (docs/gamification.md, "Build decisions → Profile"): who the
// user is, the Focus Streak, their lifetime numbers and their newest
// milestones, and the way to Analytics and AI Insights. Account actions (change
// password, sign out, delete account) stay in Settings, so nothing appears twice.
//
// Every number comes from the server (GET /user/stats, GET /milestones): the
// app loads only the last 100 sessions, so it can't count them itself. Only
// the milestones of Temptations Resisted are kept on the phone.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import { cachedFetch, peekCached } from '../api/client';
import { MessageCard } from '../components/PlanCard';
import {
  Badge, Card, GUTTER, Icon, Iceberg, Lantern, LinkRow, NONE, ProgressBar, RoundButton, Stars, Stats, TAB_BAR_SPACE, Txt, Water,
  useUI, type Star, Spinner, PullRefresh, PullSpinner,
} from '../ui';
import { dayMonth } from '../utils/dates';
import { hLight } from '../utils/haptics';
import {
  focusTotalText, newestEarned, nextMilestone, progressRatio, progressShort, progressText, type Milestone,
} from '../utils/milestones';
import { whenFlushed } from '../utils/pendingEnds';
import { useResponsive } from '../utils/responsive';
import { isFocusStreak, streakText, unitWord } from '../utils/streak';
import { useMilestones } from '../utils/useMilestones';
import { toDateStr } from '../store/sessions';
import { useScreenEvents } from '../utils/screenEvents';

type UserStats = { sessions: number; totalFocusSec: number; focusStreak?: unknown };

const STATS_PATH = '/user/stats';

// Night only, in the streak card. From design/layout/BarProfile.txt.
const STARS: Star[] = [
  [220, 56, 3], [116, 120, 2], [323, 127, 1], [114, 41, 1], [175, 102, 2], [188, 21, 3], [186, 60, 1], [157, 28, 2],
  [26, 115, 1], [203, 84, 3], [229, 13, 2], [231, 80, 1], [157, 76, 1], [140, 109, 2], [158, 124, 1],
];
// Where the freezes stand in the water: the first is the largest.
const BERGS = [{ left: 196, bottom: 30, size: 66 }, { left: 262, bottom: 34, size: 50 }];

const sinceText = (iso?: string) =>
  iso ? `Since ${new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}` : null;

export default function ProfileScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const { user, token } = nav;

  // The last answers show at once (api/client cache); load() refreshes them.
  const [stats, setStats] = useState<UserStats | undefined>(() => peekCached<UserStats>(STATS_PATH, token));
  const { milestones, load: loadMilestones } = useMilestones(token);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      // Offline ends go first, so their sessions are counted.
      await whenFlushed();
      const [s] = await Promise.all([cachedFetch<UserStats>(STATS_PATH, token), loadMilestones()]);
      setStats(s);
      if (isFocusStreak(s.focusStreak)) nav.applyStreak(s.focusStreak);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      setError(e?.message || "Couldn't load your profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, loadMilestones]);

  useEffect(() => { load(); }, [load]);
  useScreenEvents({ onReturn: load });

  const since = sinceText(user.createdAt);
  // The streak just loaded with the stats, else the last one the server sent.
  const streak = stats && isFocusStreak(stats.focusStreak) ? stats.focusStreak : nav.streak;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingHorizontal: GUTTER + sidePadding, paddingTop: top + 11, paddingBottom: TAB_BAR_SPACE + (nav.hasLiveSession ? 60 : 0) }}
      showsVerticalScrollIndicator={false}
      refreshControl={<PullRefresh refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
    >
      <PullSpinner on={refreshing} top={top} />
      <View style={styles.header}>
        {nav.canGoBack && <RoundButton icon="back" label="Back" onPress={nav.goBack} />}
        <View style={[styles.initial, { borderColor: c.line, backgroundColor: c.water }]} accessibilityElementsHidden>
          <Txt t="chat18" allowFontScaling={false}>{(user.name || '?').charAt(0).toUpperCase()}</Txt>
        </View>
        <View style={styles.grow}>
          <Txt t="number24" numberOfLines={1} accessibilityRole="header">{user.name}</Txt>
          {since && <Txt t="small13" tone="muted">{since}</Txt>}
        </View>
        <RoundButton icon="gear" label="Settings" onPress={() => nav.navigate('Settings')} />
      </View>

      <View style={styles.column}>
        {stats && milestones ? (
          <>
            {/* Showing the last answer; this refresh failed. */}
            {error && <Txt t="small13" tone="danger" center>Couldn't refresh. Pull down to try again.</Txt>}

            <StreakCard streak={streak} />

            <Stats items={[
              { value: String(stats.sessions), label: 'Sessions' },
              { value: focusTotalText(stats.totalFocusSec), label: 'Total focus' },
              { value: streak ? streakText(streak.longest, streak.unit) : NONE, label: 'Best streak' },
            ]} />

            <MilestonesCard milestones={milestones} onPress={() => { hLight(); nav.navigate('Milestones'); }} />
          </>
        ) : loading ? (
          <Spinner style={styles.loading} />
        ) : error ? (
          <MessageCard onPress={() => { setLoading(true); load(); }}>{`${error} Tap to try again.`}</MessageCard>
        ) : null}

        <Card>
          <LinkRow first icon="chart" title="Analytics" onPress={() => nav.navigate('Analytics')} />
          <LinkRow icon="bulb" title="AI Insights" onPress={() => nav.navigate('AIInsights')} />
        </Card>
      </View>
    </ScrollView>
  );
}

/** The streak over the sea, with a lantern, and an iceberg for every freeze. */
function StreakCard({ streak }: { streak: NavProps['streak'] }) {
  const c = useUI();
  const held = streak?.freezes ?? 0;
  const max  = Math.max(streak?.maxFreezes ?? 2, held);
  const freezes = `${held} of ${max} ${max === 1 ? 'freeze' : 'freezes'}`;
  const weekly = streak?.mode === 'WEEKLY';
  return (
    <Card>
      <Stars at={STARS} />
      <View
        style={styles.streak}
        accessible
        accessibilityLabel={streak
          ? `Current streak: ${streakText(streak.current, streak.unit)}. ${freezes}.${weekly ? ' Freezes are kept, and work again in Daily mode.' : ''}`
          : 'Current streak: not loaded yet'}
      >
        {streak && BERGS.slice(0, max).map(({ size, ...at }, i) => (
          <View key={i} style={[styles.pinned, at, i >= held && { opacity: 0.3 }]}><Iceberg dry size={size} /></View>
        ))}
        <Water tall={58} style={styles.water} />
        <View style={[styles.line, { backgroundColor: c.line }]} />
        <View style={styles.lantern}><Lantern size={92} /></View>

        <View style={styles.count}>
          <Txt t="label13">Current streak</Txt>
          <View style={styles.number}>
            <Txt t="number48" tone={streak ? 'ink' : 'muted'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.big}>
              {streak ? streak.current : NONE}
            </Txt>
            {streak && <Txt t="number18">{unitWord(streak.current, streak.unit)}</Txt>}
          </View>
        </View>

        {streak && (
          <View style={[styles.freezes, weekly && { bottom: 7 }]}>
            <Txt t="body14">{freezes}</Txt>
            {weekly && <Txt t="tiny12" numberOfLines={1} adjustsFontSizeToFit>Freezes are kept, and work again in Daily mode.</Txt>}
          </View>
        )}
      </View>
    </Card>
  );
}

/** The newest badges, and the one that comes next. */
function MilestonesCard({ milestones, onPress }: { milestones: Milestone[]; onPress: () => void }) {
  const c = useUI();
  const earned = milestones.filter(m => m.earned).length;
  const newest = newestEarned(milestones);
  const next = nextMilestone(milestones);
  return (
    <Card>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Milestones, ${earned} of ${milestones.length} earned`}
        accessibilityHint={newest.length ? `Newest: ${newest.map(m => m.title).join(', ')}` : undefined}
        style={({ pressed }) => pressed && { opacity: 0.7 }}
      >
        <View style={styles.milestonesHead}>
          <Txt t="label13" style={styles.grow}>Milestones</Txt>
          <Txt t="small13" tone="muted" style={styles.of}>{earned} of {milestones.length}</Txt>
          <Icon name="next" size={16} />
        </View>
        {newest.length > 0 ? (
          <View style={styles.badges}>
            {newest.map(m => (
              <View key={m.key} style={styles.badge}>
                <Badge id={m.key} earned size={64} />
                <Txt t="tiny12" tone="muted" center numberOfLines={1} style={styles.date}>
                  {m.earnedAt ? dayMonth(toDateStr(new Date(m.earnedAt))) : 'Earned'}
                </Txt>
              </View>
            ))}
          </View>
        ) : (
          <Txt t="body14" tone="muted" style={styles.none}>Nothing earned yet. Finish your first full session to earn First Drop.</Txt>
        )}
      </Pressable>
      {next && (
        <View
          style={[styles.next, { borderTopColor: c.hair }]}
          accessible
          accessibilityLabel={`Next: ${next.title}, ${progressText(next.progress)}`}
        >
          <Txt t="small13" numberOfLines={1} style={styles.nextTitle}>Next: {next.title}</Txt>
          <View style={styles.bar}><ProgressBar value={progressRatio(next.progress)} height={10} label={progressText(next.progress)} /></View>
          <Txt t="tiny12" tone="muted">{progressShort(next.progress)}</Txt>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  grow:    { flex: 1, minWidth: 0 },
  header:  { flexDirection: 'row', alignItems: 'center', gap: 12 },
  initial: { width: 46, height: 46, borderWidth: 1, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  column:  { paddingTop: 16, gap: 14 },
  loading: { paddingVertical: 48 },

  streak:  { height: 196 },
  pinned:  { position: 'absolute' },
  water:   { position: 'absolute', left: 0, bottom: 0 },
  line:    { position: 'absolute', right: 53, top: -2, width: 1, height: 16 },
  lantern: { position: 'absolute', right: 10, top: 5 },
  count:   { position: 'absolute', left: 18, right: 112, top: 14 },
  number:  { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  big:     { fontSize: 64, lineHeight: 68, flexShrink: 1 },
  freezes: { position: 'absolute', left: 18, right: 18, bottom: 14 },

  milestonesHead: { flexDirection: 'row', alignItems: 'center', paddingTop: 13, paddingHorizontal: 16, paddingBottom: 8 },
  of:        { marginRight: 8 },
  badges:    { flexDirection: 'row', paddingHorizontal: 8, paddingBottom: 12 },
  badge:     { width: '25%', alignItems: 'center' },
  date:      { marginTop: 4 },
  none:      { paddingHorizontal: 16, paddingBottom: 13 },
  next:      { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 16, borderTopWidth: 1 },
  nextTitle: { flexShrink: 1 },
  bar:       { flex: 1, minWidth: 48 },
});
