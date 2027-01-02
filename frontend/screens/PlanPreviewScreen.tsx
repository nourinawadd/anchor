// frontend/screens/PlanPreviewScreen.tsx
// Step 3 of 3 of "Plan my study": the DRAFT plan (GET /planner/draft): why this
// plan, totals, what didn't fit, and the blocks. "Approve plan" makes it ACTIVE;
// "Edit tasks" reopens the saved tasks (PlanReview in saved mode). Also reached
// from the Planner's re-plan note.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import BottomBar from '../components/BottomBar';
import PlanCard, { MessageCard } from '../components/PlanCard';
import { Button, Card, GUTTER, Note, SubHeader, Tag, Txt, useUI, type BadgeColor, type Star, Spinner } from '../ui';
import { useResponsive } from '../utils/responsive';
import { clockText } from '../utils/clock';
import { formatMinutes } from '../utils/sessionSetup';
import { toDateStr } from '../store/sessions';
import { getDraft, approvePlan, type PlanBlock, type StudyPlan } from '../api/planner';
import { longDay, shortDay } from '../utils/dates';
import { blocksByDay, minutesOf } from '../utils/plan';
import { hLight, hSuccess } from '../utils/haptics';
import { useScreenEvents } from '../utils/screenEvents';

// Night only, in the plan card. From design/layout/PlanPreview.txt.
const STARS: Star[] = [[221, 16, 3], [297, 90, 2], [140, 30, 1], [191, 26, 1]];

/** Sessions carried over from the plan before. A new one has no tag. */
const tagOf = (b: PlanBlock): { label: string; color?: BadgeColor } | null =>
  b.status === 'DONE' ? { label: 'Done', color: 'foam' }
  : b.status === 'MISSED' ? { label: 'Missed', color: 'coral' }
  : b.status === 'SKIPPED' ? { label: 'Skipped' }
  : b.status === 'PLANNED' && b.locked ? { label: 'Kept', color: 'sea' }
  : null;

export default function PlanPreviewScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];
  const today = toDateStr(new Date());

  const [plan,      setPlan]      = useState<StudyPlan | null>(null);
  const [loaded,    setLoaded]    = useState(false);
  const [error,     setError]     = useState(false);
  const [approving, setApproving] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      setPlan((await getDraft(nav.token)).plan);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      setError(true);
    } finally {
      setLoaded(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.token]);

  useEffect(() => { load(); }, [load]);
  useScreenEvents({ onReturn: load });   // e.g. the tasks were edited

  // Upcoming blocks (a re-plan also carries earlier, kept ones).
  const upcoming = useMemo(
    () => blocksByDay((plan?.blocks ?? []).filter(b => b.dateStr >= today)).flatMap(d => d.blocks),
    [plan, today],
  );

  const planned   = (plan?.blocks ?? []).filter(b => b.status === 'PLANNED');
  const taskCount = new Set(planned.map(b => b.taskId)).size;
  const numbers = [
    { value: String(planned.length), label: planned.length === 1 ? 'session' : 'sessions' },
    { value: formatMinutes(minutesOf(planned)), label: 'of study' },
    { value: String(taskCount), label: taskCount === 1 ? 'task' : 'tasks' },
  ];

  const courseName = (id: string) => categories.find(x => x.id === id)?.name ?? 'Study';

  const editTasks = () => { hLight(); nav.navigate('PlanReview', { reviewMode: 'saved' }); };

  const approve = async () => {
    if (!plan || approving) return;
    hLight();
    setApproving(true);
    try {
      await approvePlan(plan.id, nav.token);
      hSuccess();
      // The Planner shows "Plan saved" for a fresh timestamp only.
      nav.backTo('Planner', { planSaved: String(Date.now()) });
    } catch (e: any) {
      setApproving(false);
      if (e?.status === 401) { nav.signOut(); return; }
      if (e?.status === 404) {
        Alert.alert('This draft is gone', 'It was replaced or approved elsewhere. Make a new plan.', [
          { text: 'OK', onPress: () => nav.backTo('Planner') },
        ]);
        return;
      }
      Alert.alert("Couldn't approve the plan", e?.message || 'Please try again.');
    }
  };

  const renderBlock = (b: PlanBlock, i: number) => {
    const tag = tagOf(b);
    const [weekday, date] = shortDay(b.dateStr).split(' ');
    const title  = b.taskTitle ?? 'Study';
    const detail = [formatMinutes(b.durationMinutes), courseName(b.categoryId), b.kind === 'REVIEW' && 'review'].filter(Boolean).join(', ');
    return (
      <View
        key={b.id}
        style={[styles.block, i > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}
        accessible
        accessibilityLabel={[title, longDay(b.dateStr), clockText(b.startTime), detail, tag?.label].filter(Boolean).join(', ')}
      >
        <View style={styles.day}>
          <Txt t="tiny12" tone="muted">{weekday}</Txt>
          <Txt t="number18" style={styles.date}>{date}</Txt>
        </View>
        <View style={styles.what}>
          <Txt t="body15" numberOfLines={1}>{title}</Txt>
          <Txt t="small13" tone="muted" numberOfLines={2}>{detail}</Txt>
          {tag && <View style={styles.tag}><Tag label={tag.label} color={tag.color} /></View>}
        </View>
        <Txt t="body14">{clockText(b.startTime)}</Txt>
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <SubHeader small={plan ? 'Step 3 of 3, draft, not saved yet' : 'Step 3 of 3'} title="Your new plan" onBack={nav.goBack} top={top} />
        <View style={styles.column}>
          {!loaded && <Spinner style={styles.spinner} />}

          {error && <MessageCard onPress={load}>Couldn't load your draft plan. Tap to try again.</MessageCard>}

          {loaded && !error && !plan && (
            <MessageCard>There's no draft plan waiting. Start with “Plan my study” on the Study Planner.</MessageCard>
          )}

          {plan && (
            <>
              <PlanCard
                label="Why this plan"
                source={plan.explanationSource === 'fallback' ? 'Based on your data' : undefined}
                text={plan.explanation}
                numbers={numbers}
                stars={STARS}
              />

              {plan.warnings.map((w, i) => <Note key={i} icon="alert" tone="coral">{w.message}</Note>)}

              {upcoming.length > 0
                ? <Card>{upcoming.map(renderBlock)}</Card>
                : <MessageCard>No sessions fit yet. Add study hours, or edit your tasks' deadlines or study time.</MessageCard>}
            </>
          )}
        </View>
      </ScrollView>

      {plan && (
        <BottomBar>
          <View style={styles.pair}>
            <Button kind="secondary" label="Edit tasks" onPress={editTasks} disabled={approving} style={styles.half} />
            <Button icon="check" label="Approve plan" onPress={approve} busy={approving} style={styles.half} />
          </View>
        </BottomBar>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  column:  { paddingTop: 16, paddingHorizontal: GUTTER, gap: 20 },
  spinner: { paddingVertical: 24 },

  block: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 8, paddingHorizontal: 16 },
  day:   { width: 52 },
  date:  { lineHeight: 22 },
  what:  { flex: 1, minWidth: 0 },
  tag:   { flexDirection: 'row', marginTop: 4 },

  pair: { flexDirection: 'row', gap: 12 },
  half: { flex: 1, paddingHorizontal: 8 },
});
