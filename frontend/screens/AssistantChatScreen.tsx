// frontend/screens/AssistantChatScreen.tsx
// "Ask anything" (AI Insights → How can I help?): the app's assistant
// (POST /ai/assistant). One message can be answered by the focus coach, the
// study planner and the study agent together; see docs/study-frontend.md §6.
//
// Not saved: each message is answered on its own and the thread lives only
// while the screen is open. Tasks the planner reads from a message are shown
// in a confirm card and are never saved without the student's tap.
import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, Platform, KeyboardAvoidingView,
  ActivityIndicator, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeaderLeft from '../components/HeaderLeft';
import PageSheet, { type PageRef } from '../components/course/PageSheet';
import StudyAnswer from '../components/course/StudyAnswer';
import TaskConfirmCard from '../components/TaskConfirmCard';
import { NavProps } from '../App';
import { ui } from '../constants/theme';
import { askAssistant, type AssistantReply, type AssistantPart, type AssistantAction } from '../api/assistant';
import { listCourses, createSet, type Citation, type StudyCourse } from '../api/study';
import { replan } from '../api/planner';
import { reviewParams } from './PlanInputScreen';
import { setCourseTab } from './CourseScreen';
import { hLight } from '../utils/haptics';
import { GlassButton } from '../components/Glass';

const C = ui.color;
const MAX_LEN = 1000;

type Item =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'ai'; reply: AssistantReply }
  | { id: string; role: 'notice'; text: string; retry?: string };

const SUGGESTIONS = [
  "What's due this week?",
  'I have a quiz Friday at 8 pm',
  'How was my focus this week?',
  'Quiz me on my notes',
];

// The thread survives leaving to Edit / the plan and coming back (the screen
// remounts on back) for the rest of the app session — per account, never saved.
const threads = new Map<string, Item[]>();

const NUDGE_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  WEAK_TOPIC: 'school-outline', FOCUS_RISK: 'speedometer-outline', DEADLINE_SOON: 'time-outline',
  MISSED_BLOCKS: 'calendar-clear-outline', STOPPED_EARLY: 'pause-circle-outline',
};

const unavailableText = (p: Extract<AssistantPart, { status: 'unavailable' }>) => {
  if (p.reason === 'daily_limit') return "You've reached today's AI limit. Please try again tomorrow.";
  if (p.reason === 'no_courses') return p.notice || 'Add a course and upload your lecture notes in Study, then I can answer from them.';
  if (p.reason === 'course_not_found') return "I couldn't find that course.";
  return p.notice || "Couldn't answer this part right now.";
};

const sourceLabel = (p: AssistantPart) =>
  p.agent === 'focus' ? 'From your focus data' : p.agent === 'planner' ? 'From your study plan' : 'From your courses';

export default function AssistantChatScreen({ nav }: { nav: NavProps }) {
  const categories = nav.user.categories ?? [];
  const threadKey = nav.user.email;
  const [items,    setItems]    = useState<Item[]>(() => threads.get(threadKey) ?? []);
  useEffect(() => { threads.set(threadKey, items.filter(i => i.role !== 'notice')); }, [items, threadKey]);
  const [draft,    setDraft]    = useState('');
  const [sending,  setSending]  = useState(false);
  const [acting,   setActing]   = useState<string | null>(null);   // action key in progress
  const [viewCite, setViewCite] = useState<PageRef | null>(null);
  const courses = useRef<StudyCourse[] | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [items, sending]);

  const send = async (raw: string) => {
    const text = raw.trim().slice(0, MAX_LEN);
    if (!text || sending) return;
    hLight();
    setDraft('');
    setSending(true);
    setItems(list => [...list.filter(i => i.role !== 'notice'), { id: `u${Date.now()}`, role: 'user', text }]);
    try {
      const reply = await askAssistant(text, nav.token);
      if (alive.current) setItems(list => [...list, { id: `a${Date.now()}`, role: 'ai', reply }]);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      if (!alive.current) return;
      setItems(list => [...list, {
        id: `n${Date.now()}`, role: 'notice', retry: text,
        text: e?.status === 429 ? 'Slow down — try again in a minute.'
          : e?.status ? (e?.message || "The assistant couldn't answer right now.")
          : "Couldn't reach the assistant. Check your connection.",
      }]);
    } finally {
      if (alive.current) setSending(false);
    }
  };

  // Action courseIds are study course ids; the course screens use category ids.
  const categoryOf = async (studyCourseId: string): Promise<string | null> => {
    if (!courses.current) courses.current = (await listCourses(nav.token)).courses;
    const id = courses.current.find(c => c.id === studyCourseId)?.categoryId ?? null;
    return id && categories.some(c => c.id === id) ? id : null;
  };

  const run = async (a: AssistantAction, key: string) => {
    if (acting) return;
    hLight();
    switch (a.type) {
      case 'OPEN_PLAN':  nav.navigate('Planner'); return;
      case 'START_PLAN': nav.navigate('PlanInput'); return;
      case 'OPEN_STUDY': nav.navigate('Subjects'); return;
      case 'START_SESSION':
        nav.navigate('CreateSession', {
          categoryId: a.categoryId,
          customName: a.title,
          minutes:    String(a.minutes),
          ...(a.planBlockId ? { planBlockId: a.planBlockId } : { prefillFrom: 'suggestion' }),
        });
        return;
    }
    setActing(key);
    try {
      if (a.type === 'REPLAN') {
        await replan(nav.token);
        nav.navigate('PlanPreview');
      } else if (a.type === 'OPEN_COURSE') {
        const cat = await categoryOf(a.courseId);
        if (cat) nav.navigate('Course', { courseId: cat }); else nav.navigate('Subjects');
      } else if (a.type === 'START_QUIZ') {
        const { set } = await createSet(a.courseId, { kind: 'quiz', ...(a.topic ? { topic: a.topic } : {}) }, nav.token);
        const cat = await categoryOf(a.courseId);
        nav.navigate('Quiz', { courseId: cat ?? '', setId: set.id });
      }
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      Alert.alert(
        a.type === 'START_QUIZ' ? "Couldn't make the quiz" : a.type === 'REPLAN' ? "Couldn't update your plan" : "Couldn't open it",
        e?.code === 'NO_MATERIALS' ? 'Upload notes to this course first.'
          : e?.code === 'TOPIC_NOT_FOUND' ? "Couldn't find that topic in your notes."
          : e?.code === 'DAILY_LIMIT' ? "You've reached today's AI limit. Please try again tomorrow."
          : e?.status === 429 ? 'Slow down — try again in a minute.'
          : (e?.message || 'Please try again.'),
      );
    } finally {
      if (alive.current) setActing(null);
    }
  };

  const actionLabel = (a: AssistantAction, r: AssistantReply): string | null => {
    switch (a.type) {
      case 'OPEN_PLAN':  return 'Open my plan';
      case 'REPLAN':     return 'Update my plan';
      case 'START_PLAN': return 'Make a study plan';
      case 'OPEN_STUDY': return 'Open Study';
      case 'OPEN_COURSE': {
        const p = r.parts.find(x => x.agent === 'study' && x.status === 'ok' && 'courseId' in x && x.courseId === a.courseId) as { courseName?: string } | undefined;
        return p?.courseName ? `Open ${p.courseName}` : 'Open course';
      }
      case 'START_QUIZ': return a.topic ? `Quiz me on “${a.topic}”` : 'Start a quiz';
      case 'START_SESSION': return `Start ${a.minutes}-min session`;
      default:          return null;   // REVIEW_TASKS has its own card
    }
  };

  const openCite = (c: Citation) => {
    hLight();
    setViewCite({ materialId: c.materialId, fileName: c.fileName, page: c.page, quote: c.quote });
  };

  const goUpload = async (studyCourseId?: string) => {
    hLight();
    const cat = studyCourseId ? await categoryOf(studyCourseId).catch(() => null) : null;
    if (cat) { setCourseTab(cat, 'materials'); nav.navigate('Course', { courseId: cat }); }
    else nav.navigate('Subjects');
  };

  const renderPart = (p: AssistantPart, i: number) => {
    if (p.status === 'unavailable') {
      return (
        <View key={i} style={styles.part}>
          <View style={[styles.srcPill, styles.srcOther]}><Text style={[styles.srcText, styles.srcOtherText]}>{sourceLabel(p)}</Text></View>
          <Text style={styles.aiMuted}>{unavailableText(p)}</Text>
        </View>
      );
    }
    if (p.agent === 'focus') {
      return (
        <View key={i} style={styles.part}>
          <View style={[styles.srcPill, styles.srcOwn]}><Text style={[styles.srcText, styles.srcOwnText]}>{sourceLabel(p)}</Text></View>
          {p.sections.map((s, k) => (
            <View key={k} style={styles.section}>
              <Text style={styles.sectionLabel}>{s.kind === 'measured_data' ? 'FROM YOUR DATA' : 'SUGGESTION'}</Text>
              <Text style={styles.aiText}>{s.text}</Text>
            </View>
          ))}
          {p.dataGaps.length > 0 && <Text style={styles.aiMuted}>Not in your data yet: {p.dataGaps.join(' · ')}</Text>}
        </View>
      );
    }
    if (p.agent === 'planner') {
      return (
        <View key={i} style={styles.part}>
          <View style={[styles.srcPill, styles.srcOwn]}><Text style={[styles.srcText, styles.srcOwnText]}>{sourceLabel(p)}</Text></View>
          <Text style={styles.aiText}>{p.text}</Text>
          {(p.questions?.length ?? 0) > 0 && (
            <View style={styles.questions}>
              {p.questions!.map((q, k) => <Text key={k} style={styles.aiMuted}>• {q}</Text>)}
            </View>
          )}
        </View>
      );
    }
    if (p.kind === 'quiz_suggestion') {
      return (
        <View key={i} style={styles.part}>
          <View style={[styles.srcPill, styles.srcOwn]}><Text style={[styles.srcText, styles.srcOwnText]}>{p.courseName}</Text></View>
          <Text style={styles.aiText}>{p.text}</Text>
        </View>
      );
    }
    return (
      <View key={i} style={styles.part}>
        <StudyAnswer
          status={p.answerStatus}
          text={p.text}
          citations={p.citations}
          notice={p.notice}
          pillSuffix={p.answerStatus === 'answered' ? p.courseName : undefined}
          onOpenCite={openCite}
          onUpload={() => goUpload(p.courseId)}
        />
      </View>
    );
  };

  const renderItem = (it: Item) => {
    if (it.role === 'user') {
      return <View key={it.id} style={styles.userBubble}><Text style={styles.userText}>{it.text}</Text></View>;
    }
    if (it.role === 'notice') {
      return (
        <View key={it.id} style={styles.noticeBubble}>
          <Text style={styles.noticeText}>{it.text}</Text>
          {it.retry && (
            <GlassButton style={styles.smallBtn} onPress={() => send(it.retry!)}>
              <Ionicons name="refresh" size={13} color={C.onDark} />
              <Text style={styles.smallBtnText}>Try again</Text>
            </GlassButton>
          )}
        </View>
      );
    }
    const r = it.reply;
    const review = r.parts.find(p => p.agent === 'planner' && p.status === 'ok' && p.kind === 'review_tasks') as
      Extract<AssistantPart, { kind: 'review_tasks' }> | undefined;
    const buttons = r.actions
      .map((a, k) => ({ a, key: `${it.id}:${k}`, label: actionLabel(a, r) }))
      .filter(b => b.label);
    return (
      <View key={it.id} style={styles.aiGroup}>
        <View style={styles.aiBubble}>
          {r.notice && r.parts.length === 0
            ? <Text style={styles.aiText}>{r.notice}</Text>
            : r.parts.map(renderPart)}
          {r.parts.length === 0 && !r.notice && (
            <Text style={styles.aiMuted}>I couldn't find an answer to that. Try asking about your focus, your plan or your notes.</Text>
          )}
        </View>

        {review && review.tasks.length > 0 && (
          <TaskConfirmCard
            tasks={review.tasks}
            categories={categories}
            token={nav.token}
            onEdit={() => nav.navigate('PlanReview', reviewParams({
              tasks: review.tasks, questions: review.questions ?? [], source: 'llm', unavailableReason: null,
            }))}
            onPlanReady={() => nav.navigate('PlanPreview')}
            onAuthError={nav.signOut}
          />
        )}

        {r.nudges.map((n, k) => (
          <View key={k} style={styles.nudge}>
            <Ionicons name={NUDGE_ICON[n.code] ?? 'alert-circle-outline'} size={16} color={C.due.icon} />
            <Text style={styles.nudgeText}>{n.text}</Text>
          </View>
        ))}

        {buttons.length > 0 && (
          <View style={styles.actions}>
            {buttons.map(b => (
              <GlassButton key={b.key} style={styles.actionBtn} onPress={() => run(b.a, b.key)} disabled={!!acting}>
                {acting === b.key
                  ? <ActivityIndicator size="small" color={C.ink} />
                  : <Text style={styles.actionText}>{b.label}</Text>}
              </GlassButton>
            ))}
          </View>
        )}
      </View>
    );
  };

  const canSend = draft.trim().length > 0 && !sending;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <HeaderLeft nav={nav} style={styles.headerBtn} size={24} />
        <View style={styles.headerTile}><Ionicons name="chatbubbles-outline" size={16} color={C.onDark} /></View>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle} numberOfLines={1}>Ask anything</Text>
          <Text style={styles.headerSub} numberOfLines={1}>Plans, deadlines, focus and your notes · not saved</Text>
        </View>
        {items.length > 0 && (
          <GlassButton
            style={styles.headerBtn}
            onPress={() => { hLight(); setItems([]); }}
            disabled={sending}
            accessibilityLabel="Clear the chat"
          >
            <Ionicons name="create-outline" size={20} color={C.ink} />
          </GlassButton>
        )}
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.thread}
        contentContainerStyle={styles.threadBody}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {items.length === 0 && (
          <View style={styles.intro}>
            <Text style={styles.introText}>
              Ask about your study plan and deadlines, your focus, or anything in your course notes. Tell me about an exam or assignment and I'll offer to add it to your calendar — nothing is added until you confirm.
            </Text>
          </View>
        )}
        {items.map(renderItem)}
        {sending && (
          <View style={[styles.aiBubble, styles.typing]}>
            <ActivityIndicator size="small" color={C.textMuted} />
          </View>
        )}
      </ScrollView>

      {items.length === 0 && (
        <ScrollView
          horizontal
          style={styles.chipsScroll}
          contentContainerStyle={styles.chips}
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {SUGGESTIONS.map(q => (
            <GlassButton key={q} style={styles.chip} onPress={() => send(q)} disabled={sending}>
              <Text style={styles.chipText}>{q}</Text>
            </GlassButton>
          ))}
        </ScrollView>
      )}

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask anything…"
          placeholderTextColor={C.textMuted}
          maxLength={MAX_LEN}
          returnKeyType="send"
          onSubmitEditing={() => send(draft)}
          accessibilityLabel="Ask the assistant"
        />
        <GlassButton
          style={[styles.sendBtn, !canSend && styles.sendBtnOff]}
          onPress={() => send(draft)}
          disabled={!canSend}
          accessibilityLabel="Send"
        >
          <Ionicons name="paper-plane-outline" size={18} color={C.onDark} />
        </GlassButton>
      </View>

      <PageSheet pageRef={viewCite} token={nav.token} onClose={() => setViewCite(null)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.surface },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xs,
    paddingHorizontal: ui.space.xl,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    height: (Platform.OS === 'ios' ? 50 : 30) + 64,
    borderBottomWidth: 1, borderBottomColor: C.track,
  },
  headerBtn:   { width: ui.hit, height: ui.hit, alignItems: 'center', justifyContent: 'center' },
  headerTile:  { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: C.inkStrong },
  headerText:  { flex: 1, minWidth: 0, paddingLeft: ui.space.sm },
  headerTitle: { fontSize: 15, fontWeight: '700', color: C.ink },
  headerSub:   { ...ui.type.caption, color: C.textMuted },

  thread:     { flex: 1, backgroundColor: C.surfaceSunk },
  threadBody: { padding: ui.space.l3, gap: ui.space.lg },
  intro: {
    padding: ui.space.xxl, borderRadius: ui.radius.lg,
    borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderStrong,
  },
  introText: { ...ui.type.bodySm, color: C.textMuted, lineHeight: 20 },

  userBubble: {
    alignSelf: 'flex-end', maxWidth: '80%', backgroundColor: C.inkStrong,
    paddingVertical: ui.space.lg, paddingHorizontal: ui.space.xxl,
    borderTopLeftRadius: ui.radius.xxl, borderTopRightRadius: ui.radius.xxl,
    borderBottomLeftRadius: ui.radius.xxl, borderBottomRightRadius: 4,
  },
  userText: { fontSize: 14, lineHeight: 20, color: C.onDark },

  aiGroup:  { gap: ui.space.md },
  aiBubble: {
    alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: C.surface,
    borderWidth: 1, borderColor: C.track, gap: ui.space.xl,
    paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xxl,
    borderTopLeftRadius: ui.radius.xxl, borderTopRightRadius: ui.radius.xxl,
    borderBottomRightRadius: ui.radius.xxl, borderBottomLeftRadius: 4,
  },
  typing:       { paddingHorizontal: ui.space.l4 },
  part:         { gap: ui.space.md },
  srcPill:      { alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: ui.space.md, borderRadius: ui.radius.pill },
  srcOwn:       { backgroundColor: C.plan.bg },
  srcOther:     { backgroundColor: C.neutral.bg },
  srcText:      { fontSize: 11, fontWeight: '700' },
  srcOwnText:   { color: C.plan.text },
  srcOtherText: { color: C.neutral.text },
  section:      { gap: 3 },
  sectionLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.8, color: C.textMuted },
  aiText:       { fontSize: 14, lineHeight: 21, color: C.ink },
  aiMuted:      { ...ui.type.bodySm, color: C.textMuted },
  questions:    { gap: 2 },

  nudge: {
    alignSelf: 'flex-start', maxWidth: '88%', flexDirection: 'row', alignItems: 'flex-start', gap: ui.space.md,
    backgroundColor: C.due.bg, borderWidth: 1, borderColor: C.due.border, borderRadius: ui.radius.lg,
    paddingVertical: ui.space.lg, paddingHorizontal: ui.space.xl,
  },
  nudgeText: { ...ui.type.bodySm, flex: 1, color: C.due.text },

  actions:   { flexDirection: 'row', flexWrap: 'wrap', gap: ui.space.md },
  actionBtn: {
    height: 34, minWidth: 80, paddingHorizontal: ui.space.xxl, borderRadius: ui.radius.pill,
    borderWidth: 1, borderColor: C.ink, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center',
  },
  actionText: { fontSize: 13, fontWeight: '600', color: C.ink },

  noticeBubble: {
    alignSelf: 'flex-start', maxWidth: '88%', gap: ui.space.lg,
    backgroundColor: C.due.bg, borderWidth: 1, borderColor: C.due.border,
    paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xxl, borderRadius: ui.radius.xxl,
  },
  noticeText: { ...ui.type.bodySm, color: C.due.text },
  smallBtn: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: ui.space.sm,
    height: 32, paddingHorizontal: ui.space.xl, borderRadius: ui.radius.pill, backgroundColor: C.inkStrong,
  },
  smallBtnText: { fontSize: 12, fontWeight: '600', color: C.onDark },

  chipsScroll: { flexGrow: 0 },
  chips:       { paddingTop: ui.space.lg, paddingHorizontal: ui.space.l3, gap: ui.space.md },
  chip: {
    height: 34, paddingHorizontal: ui.space.xxl, borderRadius: ui.radius.pill,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '500', color: C.ink },

  inputRow: {
    flexDirection: 'row', gap: ui.space.md,
    paddingTop: ui.space.lg, paddingHorizontal: ui.space.l3, paddingBottom: Platform.OS === 'ios' ? 34 : ui.space.l6,
  },
  input: {
    flex: 1, minWidth: 0, height: 46, borderRadius: ui.radius.pill, borderWidth: 1, borderColor: C.border,
    paddingHorizontal: ui.space.l3, fontSize: 14, color: C.ink, backgroundColor: C.surfaceSunk,
  },
  sendBtn:    { width: 46, height: 46, borderRadius: 23, backgroundColor: C.inkStrong, alignItems: 'center', justifyContent: 'center' },
  sendBtnOff: { opacity: 0.5 },
});
