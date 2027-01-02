// The Study tab: the next session of the study plan (GET /planner/plan), the
// courses with their open tasks (GET /planner/tasks), and the next deadline.
// Courses are the user's categories.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import AddCourseSheet from '../components/AddCourseSheet';
import AssistantButton from '../components/AssistantButton';
import { MessageCard } from '../components/PlanCard';
import {
  AddButton, Button, Card, Compass, GUTTER, Icon, LetterTile, RoundButton, Row, Section, SmallButton, Stars, TabHeader, Tag, Txt,
  Water, subjectColor, useUI, type Star, Spinner, PullRefresh, PullSpinner,
} from '../ui';
import { useResponsive } from '../utils/responsive';
import { toDateStr } from '../store/sessions';
import { getActivePlan, listTasks, peekActivePlan, type StudyPlan, type StudyTask } from '../api/planner';
import { addDays, dayMonth, daysBetween, shortDayMonth } from '../utils/dates';
import { clockText } from '../utils/clock';
import { formatMinutes } from '../utils/sessionSetup';
import { KIND_LABEL, blocksLeft, canStartBlock, dueWords, minutesOf, nextDeadline } from '../utils/plan';
import { blockSessionParams } from '../utils/planBlock';
import { hLight } from '../utils/haptics';
import { useScreenEvents } from '../utils/screenEvents';

const MAX_COURSES = 3;   // the app's category limit
// Night only, in the plan card. From design/layout/BarStudy.txt.
const STARS: Star[] = [
  [235, 11, 1], [173, 116, 3], [302, 104, 1], [240, 68, 1], [162, 23, 2], [176, 63, 1], [121, 101, 1], [229, 108, 3],
  [106, 20, 1], [257, 41, 1], [199, 97, 3], [276, 87, 1], [213, 34, 1], [149, 93, 2], [201, 57, 1],
];

export default function StudyScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];

  // The last plan shows at once (api/client cache); load() refreshes it.
  const [plan,       setPlan]       = useState<StudyPlan | null>(() => peekActivePlan(nav.token)?.plan ?? null);
  const [planLoaded, setPlanLoaded] = useState(() => peekActivePlan(nav.token) !== undefined);
  const [planError,  setPlanError]  = useState(false);
  const [tasks,      setTasks]      = useState<StudyTask[] | null>(null);
  const [tasksError, setTasksError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [addOpen,    setAddOpen]    = useState(false);

  const load = useCallback(async () => {
    const [planRes, tasksRes] = await Promise.allSettled([getActivePlan(nav.token), listTasks(nav.token)]);
    if ([planRes, tasksRes].some(r => r.status === 'rejected' && r.reason?.status === 401)) { nav.signOut(); return; }
    if (planRes.status === 'fulfilled') setPlan(planRes.value.plan);
    if (tasksRes.status === 'fulfilled') setTasks(tasksRes.value.tasks);
    setPlanError(planRes.status === 'rejected');
    setTasksError(tasksRes.status === 'rejected');
    setPlanLoaded(true);
    setRefreshing(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.token]);

  useEffect(() => { load(); }, [load]);
  useScreenEvents({ onReturn: load });

  const today = toDateStr(new Date());
  const dayWord = (d: string) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : shortDayMonth(d));

  // ── Up next ──
  const left = blocksLeft(plan?.blocks ?? []);
  const next = left[0];
  const openPlan = () => { hLight(); nav.navigate('Planner'); };

  const upNext = !planLoaded ? (
    <Card style={styles.planLoading}><Spinner /></Card>
  ) : planError && !plan ? (
    <MessageCard onPress={load}>Couldn't load your plan. Tap to try again.</MessageCard>
  ) : (
    <Card>
      <Stars at={STARS} />
      <View style={styles.plan}>
        <Water tall={56} style={styles.water} />
        <Compass size={64} style={styles.compass} />
        <View style={styles.next}>
          {!plan ? (
            <>
              <Txt t="head21">No study plan yet</Txt>
              <Txt t="small13" tone="muted">Tell Anchor what's coming up and it plans your week.</Txt>
            </>
          ) : (
            <>
              <Txt t="label13">Up next</Txt>
              <Txt t="head21" numberOfLines={2} style={styles.nextTitle}>{next ? next.taskTitle ?? 'Study' : 'Nothing left to study'}</Txt>
              {next && (
                <Txt t="small13" tone="muted">
                  {dayWord(next.dateStr)}, {clockText(next.startTime)}, {formatMinutes(next.durationMinutes)}
                </Txt>
              )}
            </>
          )}
          {next && canStartBlock(next, today) && (
            <View style={styles.start}>
              <SmallButton
                icon="play"
                label="Start"
                onPress={() => { hLight(); nav.navigate('CreateSession', blockSessionParams(next)); }}
                accessibilityLabel={`Start ${next.taskTitle ?? 'study block'}`}
              />
            </View>
          )}
          {next?.status === 'IN_PROGRESS' && (
            <View style={styles.start}>
              {nav.hasLiveSession
                ? <SmallButton kind="secondary" label="Open" onPress={() => nav.navigate('ActiveSession')} accessibilityLabel="Open the running session" />
                : <Tag label="In progress" color="foam" />}
            </View>
          )}
        </View>
        {plan && (
          <Pressable
            onPress={openPlan}
            accessibilityRole="button"
            accessibilityLabel="Open plan"
            accessibilityHint={left.length ? `${left.length} left, ${formatMinutes(minutesOf(left))}` : undefined}
            style={({ pressed }) => [styles.openPlan, pressed && { opacity: 0.7 }]}
          >
            <Txt t="body14" numberOfLines={1} style={styles.grow}>
              {left.length > 0 && `${left.length} ${left.length === 1 ? 'session' : 'sessions'} left, ${formatMinutes(minutesOf(left))}`}
            </Txt>
            <Txt t="label13">Open plan</Txt>
            <Icon name="next" size={16} />
          </Pressable>
        )}
      </View>
    </Card>
  );

  // ── Courses ──
  const courseLines = (id: string): string[] => {
    if (!tasks) return [tasksError ? 'Tasks unavailable' : ' '];
    const mine = tasks.filter(t => t.categoryId === id);
    if (mine.length === 0) return ['No open tasks'];
    const due = nextDeadline(mine, today) ?? mine[0];   // the API sorts by deadline
    return [`${mine.length} open task${mine.length === 1 ? '' : 's'}`, `${KIND_LABEL[due.kind]}, ${dayMonth(due.deadline)}`];
  };
  // Two in a row. An odd last one has the row to itself.
  const pairs = Array.from({ length: Math.ceil(categories.length / 2) }, (_, i) => categories.slice(i * 2, i * 2 + 2));

  // ── Next deadline ──
  const due = nextDeadline(tasks ?? [], today);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: 118 + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
        refreshControl={<PullRefresh refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        <PullSpinner on={refreshing} top={top} />
        <TabHeader
          title="Study"
          center
          right={<RoundButton icon="clock" label="Study hours" onPress={() => { hLight(); nav.navigate('StudyHours'); }} />}
          onBack={nav.canGoBack ? nav.goBack : undefined}
          top={top}
        />

        <View style={styles.column}>
          {upNext}
          <Button kind="secondary" icon="plus" label="Plan my study" onPress={() => { hLight(); nav.navigate('PlanInput'); }} />

          <Section
            title="Courses"
            end={<Txt t="small13" tone="muted">{categories.length} of {MAX_COURSES}</Txt>}
          >
            <View style={styles.courses}>
              {categories.length === 0 ? (
                <Card style={styles.noCourse}>
                  <Txt t="body14" tone="muted">No courses yet. Add one to keep its deadlines and study plan together.</Txt>
                </Card>
              ) : (
                <Card>
                  {pairs.map((pair, i) => (
                    <View key={pair[0].id} style={[styles.pair, i > 0 && { borderTopWidth: 1, borderTopColor: c.line }]}>
                      {pair.map((course, j) => {
                        const color = subjectColor(course.id, categories);
                        const lines = courseLines(course.id);
                        return (
                          <Pressable
                            key={course.id}
                            onPress={() => { hLight(); nav.navigate('Course', { courseId: course.id }); }}
                            accessibilityRole="button"
                            accessibilityLabel={[course.name, ...lines].filter(l => l.trim()).join(', ')}
                            style={({ pressed }) => [
                              styles.course,
                              { backgroundColor: c.subject[color].tint },
                              j > 0 && { borderLeftWidth: 1, borderLeftColor: c.line },
                              pressed && { opacity: 0.7 },
                            ]}
                          >
                            <View style={styles.courseTop}>
                              <LetterTile letter={course.name} color={color} />
                              <Icon name="next" size={18} />
                            </View>
                            <View>
                              <Txt t="body16" numberOfLines={1}>{course.name}</Txt>
                              {lines.map((l, k) => <Txt key={k} t="small13" tone="muted" numberOfLines={1}>{l}</Txt>)}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </Card>
              )}
              {categories.length < MAX_COURSES && (
                <AddButton label="Add a course" onPress={() => { hLight(); setAddOpen(true); }} />
              )}
            </View>
          </Section>

          {due && (
            <Section title="Next deadline">
              {/* The octopus sits at the right. */}
              <Card style={styles.due}>
                <Row
                  first
                  icon="cal"
                  title={due.title}
                  detail={`${shortDayMonth(due.deadline)}${due.deadlineTime ? `, ${clockText(due.deadlineTime)}` : ''}`}
                  end={<Txt t="small13" tone="muted">{dueWords(daysBetween(today, due.deadline))}</Txt>}
                />
              </Card>
            </Section>
          )}
        </View>
      </ScrollView>

      <AssistantButton nav={nav} onAddCourse={() => setAddOpen(true)} />

      <AddCourseSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        token={nav.token}
        onAdded={course => nav.updateUser({ categories: [...categories, course] })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  column: { paddingTop: 16, paddingHorizontal: GUTTER, gap: 14 },
  grow:   { flex: 1, minWidth: 0 },

  planLoading: { height: 184, alignItems: 'center', justifyContent: 'center' },
  plan:      { minHeight: 182, justifyContent: 'space-between' },
  water:     { position: 'absolute', left: 0, bottom: 0 },
  compass:   { position: 'absolute', right: 14, top: 12 },
  next:      { paddingTop: 13, paddingLeft: 16, paddingRight: 84, paddingBottom: 18 },
  nextTitle: { marginTop: 2 },
  start:     { flexDirection: 'row', marginTop: 4 },
  openPlan:  { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginHorizontal: 16, marginBottom: 4 },

  courses:   { gap: 10 },
  noCourse:  { padding: 16 },
  pair:      { flexDirection: 'row' },
  course:    { flex: 1, minWidth: 0, minHeight: 158, justifyContent: 'space-between', gap: 10, paddingVertical: 14, paddingHorizontal: 16 },
  courseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },

  due: { marginRight: 92 },
});
