// frontend/screens/CourseScreen.tsx
// Screen 6 of the "AI Insights + Study" design: one course's space, with
// Chats / Materials / Quizzes / Plan tabs. The course here is the user's
// category; chats, materials and quizzes belong to the study course linked to
// it (GET /study/courses/by-category, created on first open — see
// docs/study-frontend.md §1). The Plan tab shows deadlines and planned focus
// sessions from GET /planner/calendar. The ⋯ menu renames or deletes the course.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform, Alert, Modal,
  TextInput, ActivityIndicator, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeaderLeft from '../components/HeaderLeft';
import { NavProps } from '../App';
import Card from '../components/Card';
import BottomSheet from '../components/BottomSheet';
import { ui, courseColor } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { apiFetch } from '../api/client';
import { getCalendar, type PlanBlock, type StudyTask, type TaskKind } from '../api/planner';
import type { SessionCategory } from '../store/user';
import { toDateStr } from '../store/sessions';
import { addDays, longDay } from '../utils/dates';
import { clockText } from '../utils/clock';
import { hLight, hSelection, hSuccess } from '../utils/haptics';
import { GlassButton } from '../components/Glass';
import { courseForCategory, deleteStudyCourse, type StudyCourse } from '../api/study';
import ChatsTab from '../components/course/ChatsTab';
import MaterialsTab from '../components/course/MaterialsTab';
import QuizzesTab from '../components/course/QuizzesTab';

type Tab = 'chats' | 'materials' | 'quizzes' | 'plan';
const TABS: { id: Tab; label: string }[] = [
  { id: 'chats', label: 'Chats' }, { id: 'materials', label: 'Materials' },
  { id: 'quizzes', label: 'Quizzes' }, { id: 'plan', label: 'Plan' },
];
const KIND_LABEL: Record<TaskKind, string> = { EXAM: 'Exam', QUIZ: 'Quiz', ASSIGNMENT: 'Assignment', STUDY: 'Study' };
const PLAN_DAYS = 60;   // how far ahead the Plan tab looks

// The last tab per course, so coming back from a chat lands on the same tab
// (the screen remounts on back).
const lastTab = new Map<string, Tab>();
/** Open this course on a given tab next time (e.g. a chat's "Upload notes"). */
export const setCourseTab = (categoryId: string, t: Tab) => { lastTab.set(categoryId, t); };

export default function CourseScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];
  const courseId = nav.params.courseId;
  const course = categories.find(c => c.id === courseId) ?? null;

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
      const { course: c } = await courseForCategory(courseId, nav.token);
      setStudy(c);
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

  if (!course) return <View style={styles.screen} />;

  const startBlock = (b: PlanBlock) => {
    hLight();
    nav.navigate('CreateSession', {
      categoryId:  b.categoryId,
      customName:  b.taskTitle ?? 'Study',
      minutes:     String(b.durationMinutes),
      planBlockId: b.id,
      planTime:    clockText(b.startTime),
    });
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
      nav.updateUser({ categories: categories.map(c => (c.id === course.id ? updated : c)) });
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
      nav.updateUser({ categories: categories.filter(c => c.id !== course.id) });   // → back to the list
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
    : studyError ? (
      <TouchableOpacity style={styles.emptyBox} onPress={loadStudy}>
        <Text style={styles.emptyText}>Couldn't open this course's study space. Tap to try again.</Text>
      </TouchableOpacity>
    ) : <ActivityIndicator color={ui.color.textMuted} style={styles.spinner} />;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <HeaderLeft nav={nav} style={styles.headerBtn} size={24} />
        <View style={styles.headerTitleRow}>
          <View style={[styles.headerTile, { backgroundColor: courseColor(course.id, categories) }]}>
            <Text style={styles.headerTileText}>{course.name.charAt(0).toUpperCase()}</Text>
          </View>
          <Text style={styles.headerTitle} numberOfLines={1}>{course.name}</Text>
        </View>
        <TouchableOpacity style={styles.headerBtn} onPress={() => { hLight(); setMenuOpen(o => !o); }} accessibilityLabel="Course options">
          <Ionicons name="ellipsis-horizontal" size={20} color={ui.color.ink} />
        </TouchableOpacity>
      </View>

      <View style={[styles.tabs, { marginHorizontal: ui.space.l3 + sidePadding }]}>
        {TABS.map(t => (
          <GlassButton
            key={t.id}
            style={[styles.tabBtn, tab === t.id && styles.tabBtnOn]}
            onPress={() => { hSelection(); setTab(t.id); }}
            accessibilityState={{ selected: tab === t.id }}
          >
            <Text style={[styles.tabText, tab === t.id && styles.tabTextOn]}>{t.label}</Text>
          </GlassButton>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, { paddingHorizontal: ui.space.l3 + sidePadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={tab === 'plan'
          ? <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={ui.color.inkStrong} />
          : undefined}
      >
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
            <Text style={styles.sectionLabel}>DEADLINES</Text>
            {deadlines === null && !loadError && <ActivityIndicator color={ui.color.textMuted} style={styles.spinner} />}
            {loadError && (
              <TouchableOpacity style={styles.emptyBox} onPress={load}>
                <Text style={styles.emptyText}>Couldn't load this course's plan. Tap to try again.</Text>
              </TouchableOpacity>
            )}
            {deadlines?.map(t => (
              <Card key={t.id} flat padding={ui.space.xxl}>
                <View style={styles.deadlineTop}>
                  <Text style={styles.deadlineTitle} numberOfLines={1}>{t.title}</Text>
                  <View style={styles.pillDark}><Text style={styles.pillDarkText}>{KIND_LABEL[t.kind]}</Text></View>
                </View>
                <Text style={styles.meta}>
                  {longDay(t.deadline)}{t.deadlineTime ? ` · ${clockText(t.deadlineTime)}` : ''}
                </Text>
              </Card>
            ))}
            {deadlines?.length === 0 && (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No deadlines for this course yet. Add one from the calendar.</Text>
              </View>
            )}

            <Text style={[styles.sectionLabel, styles.sectionLabelGap]}>PLANNED FOCUS SESSIONS</Text>
            {blocks.map(b => (
              <Card key={b.id} flat padding={0} style={styles.blockCard}>
                <View style={styles.blockText}>
                  <Text style={styles.blockTitle} numberOfLines={1}>{b.taskTitle ?? 'Study'}</Text>
                  <Text style={styles.meta}>{longDay(b.dateStr)} · {clockText(b.startTime)} · {b.durationMinutes} min</Text>
                </View>
                <GlassButton style={styles.startBtn} onPress={() => startBlock(b)} accessibilityLabel={`Start ${b.taskTitle ?? 'study block'}`}>
                  <Ionicons name="play" size={10} color={ui.color.onDark} />
                  <Text style={styles.startBtnText}>Start</Text>
                </GlassButton>
              </Card>
            ))}
            {deadlines !== null && blocks.length === 0 && (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No study sessions planned for this course yet.</Text>
              </View>
            )}

            <TouchableOpacity style={styles.outlineBtn} onPress={() => nav.navigate('History')} activeOpacity={0.75}>
              <Text style={styles.outlineBtnText}>Open full calendar</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      {/* ⋯ menu */}
      {menuOpen && (
        <>
          <TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} activeOpacity={1} accessibilityLabel="Close menu" />
          <View style={styles.menu}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => { setMenuOpen(false); setNewName(course.name); setRenameOpen(true); }}
            >
              <Text style={styles.menuText}>Rename course</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuItem} onPress={() => { setMenuOpen(false); setConfirmDel(true); }}>
              <Text style={[styles.menuText, styles.menuDanger]}>Delete course</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      <BottomSheet visible={renameOpen} onClose={() => setRenameOpen(false)} title="Rename course">
        <TextInput
          style={styles.input}
          value={newName}
          onChangeText={setNewName}
          maxLength={100}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={rename}
          accessibilityLabel="Course name"
        />
        <GlassButton
          style={[styles.primaryBtn, styles.sheetBtn, (!newName.trim() || busy) && styles.btnOff]}
          onPress={rename}
          disabled={!newName.trim() || busy}
        >
          {busy ? <ActivityIndicator color={ui.color.onDark} /> : <Text style={styles.primaryBtnText}>Save</Text>}
        </GlassButton>
      </BottomSheet>

      {/* Delete confirmation (centred dialog, as in the design) */}
      <Modal visible={confirmDel} transparent animationType="fade" onRequestClose={() => setConfirmDel(false)}>
        <View style={styles.dialogScrim}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>Delete {course.name}?</Text>
            <Text style={styles.dialogText}>{deleteSummary} Your focus history for this course is kept.</Text>
            <View style={styles.dialogActions}>
              <TouchableOpacity style={styles.dialogCancel} onPress={() => setConfirmDel(false)} disabled={busy}>
                <Text style={styles.dialogCancelText}>Cancel</Text>
              </TouchableOpacity>
              <GlassButton style={styles.dialogDelete} onPress={remove} disabled={busy}>
                {busy ? <ActivityIndicator color={ui.color.onDark} /> : <Text style={styles.dialogDeleteText}>Delete</Text>}
              </GlassButton>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const C = ui.color;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: ui.space.xl,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    height: (Platform.OS === 'ios' ? 50 : 30) + 64,
  },
  headerBtn:      { width: ui.hit, height: ui.hit, alignItems: 'center', justifyContent: 'center' },
  headerTitleRow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ui.space.md },
  headerTile:     { width: 26, height: 26, borderRadius: ui.radius.xs, alignItems: 'center', justifyContent: 'center' },
  headerTileText: { fontSize: 13, fontWeight: '700', color: C.onDark },
  headerTitle:    { ...ui.type.title, color: C.ink, flexShrink: 1 },

  tabs: {
    flexDirection: 'row', gap: ui.space.xs, padding: ui.space.xs,
    backgroundColor: C.surface, borderRadius: ui.radius.lg,
  },
  tabBtn:    { flex: 1, height: 38, borderRadius: ui.radius.sm, alignItems: 'center', justifyContent: 'center' },
  tabBtnOn:  { backgroundColor: C.inkStrong },
  tabText:   { ...ui.type.buttonSm, color: C.ink },
  tabTextOn: { color: C.onDark },

  body: { paddingTop: ui.space.xxl, paddingBottom: 32, gap: ui.space.lg },

  sectionLabel:    { ...ui.type.capsLabel, color: C.textMuted, paddingHorizontal: ui.space.xs },
  sectionLabelGap: { paddingTop: ui.space.sm },
  spinner:         { paddingVertical: ui.space.l3 },

  deadlineTop:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: ui.space.md },
  deadlineTitle: { fontSize: 15, fontWeight: '600', color: C.ink, flexShrink: 1 },
  meta:          { ...ui.type.caption, color: C.textMuted, marginTop: ui.space.xs },
  pillDark:      { paddingVertical: 4, paddingHorizontal: ui.space.md, borderRadius: ui.radius.pill, backgroundColor: C.inkStrong },
  pillDarkText:  { fontSize: 11, fontWeight: '700', color: C.onDark },

  blockCard:  { flexDirection: 'row', alignItems: 'center', gap: ui.space.xl, paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xxl },
  blockText:  { flex: 1, minWidth: 0 },
  blockTitle: { ...ui.type.itemTitle, color: C.ink },
  startBtn: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xs,
    height: 32, paddingHorizontal: ui.space.xl, borderRadius: ui.radius.pill, backgroundColor: C.inkStrong,
  },
  startBtnText: { fontSize: 12, fontWeight: '600', color: C.onDark },

  emptyBox: {
    padding: ui.space.xxl, borderRadius: ui.radius.lg,
    borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderStrong,
  },
  emptyText: { ...ui.type.bodySm, color: C.textMuted },

  primaryBtn: {
    height: 48, borderRadius: ui.radius.lg, backgroundColor: C.inkStrong,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ui.space.sm,
  },
  primaryBtnText: { fontSize: 14, fontWeight: '600', color: C.onDark },
  sheetBtn:       { height: 52, borderRadius: ui.radius.xl },
  btnOff:         { opacity: 0.5 },
  outlineBtn: {
    height: ui.hit, borderRadius: ui.radius.lg, borderWidth: 1, borderColor: C.ink,
    alignItems: 'center', justifyContent: 'center', marginTop: ui.space.xs,
  },
  outlineBtnText: { ...ui.type.buttonSm, color: C.ink },

  menu: {
    position: 'absolute', top: (Platform.OS === 'ios' ? 50 : 30) + 56, right: ui.space.l3, width: 200,
    backgroundColor: C.surface, borderRadius: ui.radius.lg, padding: ui.space.sm, ...ui.shadow.sheet,
  },
  menuItem:   { height: 42, justifyContent: 'center', paddingHorizontal: ui.space.xl, borderRadius: ui.radius.sm },
  menuText:   { fontSize: 14, fontWeight: '500', color: C.ink },
  menuDanger: { fontWeight: '600', color: C.danger.solid },

  input: {
    height: 48, borderRadius: ui.radius.lg, borderWidth: 1, borderColor: C.border,
    paddingHorizontal: ui.space.l3, fontSize: 15, color: C.ink, backgroundColor: C.surfaceSunk,
  },

  dialogScrim:      { flex: 1, backgroundColor: C.scrim, alignItems: 'center', justifyContent: 'center', padding: ui.space.l6 },
  dialog:           { width: '100%', maxWidth: 360, backgroundColor: C.surface, borderRadius: ui.space.l5, padding: ui.space.l5, gap: ui.space.xl },
  dialogTitle:      { fontSize: 17, fontWeight: '700', color: C.ink },
  dialogText:       { ...ui.type.body, color: C.textMuted, lineHeight: 21 },
  dialogActions:    { flexDirection: 'row', justifyContent: 'flex-end', gap: ui.space.md },
  dialogCancel: {
    height: 42, paddingHorizontal: ui.space.l3, borderRadius: ui.radius.pill,
    borderWidth: 1, borderColor: C.border, justifyContent: 'center',
  },
  dialogCancelText: { fontSize: 14, fontWeight: '600', color: C.ink },
  dialogDelete: {
    height: 42, minWidth: 84, paddingHorizontal: ui.space.l3, borderRadius: ui.radius.pill,
    backgroundColor: C.danger.solid, alignItems: 'center', justifyContent: 'center',
  },
  dialogDeleteText: { fontSize: 14, fontWeight: '600', color: C.onDark },
});
