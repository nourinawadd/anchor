// frontend/screens/CourseScreen.tsx
// Screen 6 of the "AI Insights + Study" design: one course's space, with
// Chats / Materials / Quizzes / Plan tabs. The course here is the user's
// category; chats, materials and quizzes belong to the study course linked to
// it (GET /study/courses/by-category, created on first open — see
// docs/study-frontend.md §1). The Plan tab shows deadlines and planned focus
// sessions from GET /planner/calendar. The ⋯ menu renames or deletes the course.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import AppModal from '../components/AppModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import BottomSheet from '../components/BottomSheet';
import { MessageCard } from '../components/PlanCard';
import ChatsTab from '../components/course/ChatsTab';
import MaterialsTab from '../components/course/MaterialsTab';
import QuizzesTab from '../components/course/QuizzesTab';
import { CourseHeader, LoadError, Loading } from '../components/course/shared';
import {
  Button, Card, DialogSurface, Field, GUTTER, RoundButton, Row, Section, Segmented, SmallButton, Tag, Txt, useUI, Spinner, PullRefresh, PullSpinner,
} from '../ui';
import { useResponsive } from '../utils/responsive';
import { apiFetch } from '../api/client';
import { getCalendar, type PlanBlock, type StudyTask } from '../api/planner';
import { courseForCategory, deleteStudyCourse, type StudyCourse } from '../api/study';
import type { SessionCategory } from '../store/user';
import { toDateStr } from '../store/sessions';
import { addDays, dayMonth, fullDay, shortDayMonth } from '../utils/dates';
import { clockText } from '../utils/clock';
import { KIND_LABEL, openTasksLine } from '../utils/plan';
import { blockSessionParams } from '../utils/planBlock';
import { formatMinutes } from '../utils/sessionSetup';
import { hLight, hSelection, hSuccess } from '../utils/haptics';
import { useScreenEvents } from '../utils/screenEvents';

type Tab = 'chats' | 'materials' | 'quizzes' | 'plan';
const TABS: { id: Tab; label: string }[] = [
  { id: 'chats', label: 'Chats' }, { id: 'materials', label: 'Materials' },
  { id: 'quizzes', label: 'Quizzes' }, { id: 'plan', label: 'Plan' },
];
const PLAN_DAYS = 60;   // how far ahead the Plan tab looks

// The last tab per course, so coming back from a chat lands on the same tab
// (the screen remounts on back).
const lastTab = new Map<string, Tab>();
/** Open this course on a given tab next time (e.g. a chat's "Upload notes"). */
export const setCourseTab = (categoryId: string, t: Tab) => { lastTab.set(categoryId, t); };

export default function CourseScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];
  const courseId = nav.params.courseId;
  const course = categories.find(x => x.id === courseId) ?? null;

  const [tab,        setTabState]   = useState<Tab>(() => lastTab.get(courseId) ?? 'chats');
  const setTab = (t: Tab) => { lastTab.set(courseId, t); setTabState(t); };
  // The linked study course (chats, materials, quizzes). Fetched once per open.
  const [study,      setStudy]      = useState<StudyCourse | null>(null);
  const [studyError, setStudyError] = useState(false);
  const [deadlines,  setDeadlines]  = useState<StudyTask[] | null>(null);
  const [blocks,     setBlocks]     = useState<PlanBlock[]>([]);
  const [loadError,  setLoadError]  = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen,   setMenuOpen]   = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [newName,    setNewName]    = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy,       setBusy]       = useState(false);

  const load = useCallback(async () => {
    if (!courseId) return;
    const today = toDateStr(new Date());
    try {
      const feed = await getCalendar(today, addDays(today, PLAN_DAYS), nav.token);
      setDeadlines(feed.deadlines.filter(t => t.categoryId === courseId && t.status === 'OPEN'));
      setBlocks(feed.blocks.filter(b => b.categoryId === courseId && b.status === 'PLANNED' && b.dateStr >= feed.today));
      setLoadError(false);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      setLoadError(true);
    } finally {
      setRefreshing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, nav.token]);

  useEffect(() => { load(); }, [load]);

  const loadStudy = useCallback(async () => {
    if (!courseId) return;
    setStudyError(false);
    try {
      const { course: sc } = await courseForCategory(courseId, nav.token);
      setStudy(sc);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      setStudyError(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, nav.token]);

  useEffect(() => { loadStudy(); }, [loadStudy]);

  // The course was deleted (here or elsewhere): back to the list.
  useEffect(() => {
    if (!course) nav.backTo('Study');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course]);
  useScreenEvents({ onReturn: () => { if (course) load(); else nav.backTo('Study'); } });

  if (!course) return <View style={styles.screen} />;

  const startBlock = (b: PlanBlock) => {
    hLight();
    nav.navigate('CreateSession', blockSessionParams(b));
  };

  const rename = async () => {
    const name = newName.trim();
    if (!name || busy) return;
    if (name === course.name) { setRenameOpen(false); return; }
    setBusy(true);
    try {
      const updated = await apiFetch<SessionCategory>(`/user/categories/${course.id}`, nav.token, {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      });
      nav.updateUser({ categories: categories.map(x => (x.id === course.id ? updated : x)) });
      hSuccess();
      setRenameOpen(false);
    } catch (e: any) {
      Alert.alert("Couldn't rename the course", e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // The linked study course first (its notes, chats and quizzes), so it isn't
      // left behind without a category. A failure here doesn't block the delete.
      if (study) await deleteStudyCourse(study.id, nav.token).catch(() => {});
      await apiFetch(`/user/categories/${course.id}`, nav.token, { method: 'DELETE' });
      setConfirmDel(false);
      nav.updateUser({ categories: categories.filter(x => x.id !== course.id) });   // → back to the list
    } catch (e: any) {
      setBusy(false);
      Alert.alert("Couldn't delete the course", e?.message || 'Please try again.');
    }
  };

  const openTasks = deadlines?.length ?? 0;
  const deleteSummary = openTasks > 0 || blocks.length > 0
    ? `Its ${openTasks} open task${openTasks === 1 ? '' : 's'}, planned study sessions, notes, chats and quizzes will be removed.`
    : 'Its tasks, planned study sessions, notes, chats and quizzes will be removed.';

  const openChat = (chatId: string | null) =>
    nav.navigate('CourseChat', { courseId: course.id, chatId: chatId ?? '' });

  // Chats, materials and quizzes need the study course id first.
  const studyTab = (render: (studyId: string) => React.ReactNode) =>
    study ? render(study.id)
    : studyError ? <LoadError text="Couldn't open this course's study space." onRetry={loadStudy} />
    : <Loading />;

  const small = deadlines ? openTasksLine(deadlines, toDateStr(new Date()), dayMonth) : loadError ? 'Tasks unavailable' : ' ';
  const side = GUTTER + sidePadding;

  return (
    <View style={styles.screen}>
      <CourseHeader
        nav={nav}
        courseId={course.id}
        title={course.name}
        small={small}
        right={<RoundButton icon="dots" label="Course options" onPress={() => { hLight(); setMenuOpen(o => !o); }} />}
      />

      <View style={[styles.tabs, { paddingHorizontal: side }]}>
        <Segmented items={TABS} value={tab} onChange={t => { hSelection(); setTab(t); }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, { paddingHorizontal: side, paddingBottom: 34 + (nav.hasLiveSession ? 60 : 0) }]}
        showsVerticalScrollIndicator={false}
        refreshControl={tab === 'plan'
          ? <PullRefresh refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />
          : undefined}
      >
        <PullSpinner on={refreshing} />
        {tab === 'chats' && studyTab(id => (
          <ChatsTab courseId={id} token={nav.token} onAuthError={nav.signOut} onOpenChat={openChat} />
        ))}

        {tab === 'materials' && studyTab(id => (
          <MaterialsTab courseId={id} token={nav.token} onAuthError={nav.signOut} />
        ))}

        {tab === 'quizzes' && studyTab(id => (
          <QuizzesTab
            courseId={id}
            token={nav.token}
            onAuthError={nav.signOut}
            onNeedMaterials={() => setTab('materials')}
            onOpenSet={setId => nav.navigate('Quiz', { courseId: course.id, setId })}
          />
        ))}

        {tab === 'plan' && (
          <>
            <Section title="Deadlines">
              {deadlines === null && !loadError && <Spinner style={styles.loading} />}
              {loadError && <LoadError text="Couldn't load this course's plan." onRetry={load} />}
              {deadlines?.length === 0 && <MessageCard>No deadlines for this course yet. Add one from the calendar.</MessageCard>}
              {!!deadlines?.length && (
                <Card>
                  {deadlines.map((t, i) => (
                    <Row
                      key={t.id}
                      first={i === 0}
                      icon="cal"
                      title={t.title}
                      detail={`${fullDay(t.deadline)}${t.deadlineTime ? `, ${clockText(t.deadlineTime)}` : ''}`}
                      end={<Tag label={KIND_LABEL[t.kind]} color="coral" />}
                    />
                  ))}
                </Card>
              )}
            </Section>

            {deadlines !== null && (
              <Section title="Planned focus sessions">
                {blocks.length === 0 ? <MessageCard>No study sessions planned for this course yet.</MessageCard> : (
                  <Card>
                    {blocks.map((b, i) => (
                      <Row
                        key={b.id}
                        first={i === 0}
                        icon="clock"
                        title={b.taskTitle ?? 'Study'}
                        detail={`${shortDayMonth(b.dateStr)}, ${clockText(b.startTime)}, ${formatMinutes(b.durationMinutes)}`}
                        end={<SmallButton icon="play" label="Start" onPress={() => startBlock(b)} accessibilityLabel={`Start ${b.taskTitle ?? 'study block'}`} />}
                      />
                    ))}
                  </Card>
                )}
              </Section>
            )}

            <Button kind="secondary" icon="cal" label="Open full calendar" onPress={() => nav.navigate('History')} />
          </>
        )}
      </ScrollView>

      {/* ⋯ menu */}
      {menuOpen && (
        <>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} accessibilityRole="button" accessibilityLabel="Close menu" />
          <Card style={[styles.menu, { top: top + 61, right: side, backgroundColor: c.sheet }]}>
            <Pressable
              style={({ pressed }) => [styles.menuItem, pressed && { opacity: 0.7 }]}
              onPress={() => { setMenuOpen(false); setNewName(course.name); setRenameOpen(true); }}
              accessibilityRole="button"
            >
              <Txt>Rename course</Txt>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.menuItem, { borderTopWidth: 1, borderTopColor: c.hair }, pressed && { opacity: 0.7 }]}
              onPress={() => { setMenuOpen(false); setConfirmDel(true); }}
              accessibilityRole="button"
            >
              <Txt tone="danger">Delete course</Txt>
            </Pressable>
          </Card>
        </>
      )}

      <BottomSheet visible={renameOpen} onClose={() => setRenameOpen(false)} title="Rename course">
        <Field
          label="Course name"
          value={newName}
          onChangeText={setNewName}
          maxLength={100}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={rename}
        />
        <Button label="Save" onPress={rename} busy={busy} disabled={!newName.trim()} />
      </BottomSheet>

      <AppModal visible={confirmDel} transparent animationType="fade" onRequestClose={() => { if (!busy) setConfirmDel(false); }}>
        <View style={[styles.scrim, { backgroundColor: c.scrim }]}>
          <View style={styles.dialog}>
            <DialogSurface>
              <View>
                <Txt t="head21" center accessibilityRole="header">Delete {course.name}?</Txt>
                <Txt t="body14" tone="muted" center style={styles.dialogText}>{deleteSummary} Your focus history for this course is kept.</Txt>
              </View>
              <View style={styles.pair}>
                <Button kind="secondary" label="Cancel" onPress={() => setConfirmDel(false)} disabled={busy} style={styles.half} />
                <Button kind="coral" label="Delete" onPress={remove} busy={busy} style={styles.half} />
              </View>
            </DialogSurface>
          </View>
        </View>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  tabs:    { paddingTop: 16 },
  body:    { paddingTop: 16, gap: 16 },
  loading: { paddingVertical: 24 },

  menu:     { position: 'absolute', width: 200 },
  menuItem: { height: 44, justifyContent: 'center', paddingHorizontal: 16 },

  scrim:      { flex: 1, justifyContent: 'center' },
  dialog:     { width: '100%', maxWidth: 440, alignSelf: 'center' },
  dialogText: { lineHeight: 20, marginTop: 6 },
  pair:       { flexDirection: 'row', gap: 12 },
  half:       { flex: 1 },
});
