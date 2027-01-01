// frontend/screens/AssistantChatScreen.tsx
// "Ask anything" (AI Insights → How can I help?): the app's assistant
// (POST /ai/assistant). One message can be answered by the focus coach, the
// study planner and the study agent together; see docs/study-frontend.md §6.
//
// Not saved: each message is answered on its own and the thread lives only
// while the screen is open. Tasks the planner reads from a message are shown
// in a confirm card and are never saved without the student's tap.
import React, { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatNotice, Labelled, useKeyboardUp, Waiting } from '../components/chat';
import { MessageCard } from '../components/PlanCard';
import PageSheet, { type PageRef } from '../components/course/PageSheet';
import StudyAnswer from '../components/course/StudyAnswer';
import TaskConfirmCard from '../components/TaskConfirmCard';
import { NavProps } from '../App';
import { Bubble, Chip, Composer, GUTTER, Note, OctoReady, RoundButton, SmallButton, Txt, type IconName } from '../ui';
import { askAssistant, type AssistantReply, type AssistantPart, type AssistantAction } from '../api/assistant';
import { listCourses, createSet, type Citation, type StudyCourse } from '../api/study';
import { replan } from '../api/planner';
import { reviewParams } from './PlanInputScreen';
import { setCourseTab } from './CourseScreen';
import { hLight } from '../utils/haptics';
import { useResponsive } from '../utils/responsive';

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

const NUDGE_ICON: Record<string, IconName> = {
  WEAK_TOPIC: 'book', FOCUS_RISK: 'chart', DEADLINE_SOON: 'clock', MISSED_BLOCKS: 'cal', STOPPED_EARLY: 'pause',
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
  const { top, bottom } = useSafeAreaInsets();
  const side = GUTTER + useResponsive().sidePadding;
  const typing = useKeyboardUp();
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
      case 'OPEN_STUDY': nav.navigate('Study'); return;
    }
    setActing(key);
    try {
      if (a.type === 'REPLAN') {
        await replan(nav.token);
        nav.navigate('PlanPreview');
      } else if (a.type === 'OPEN_COURSE') {
        const cat = await categoryOf(a.courseId);
        if (cat) nav.navigate('Course', { courseId: cat }); else nav.navigate('Study');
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
      default:           return null;   // REVIEW_TASKS has its own card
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
    else nav.navigate('Study');
  };

  const gaps = (list: string[]) =>
    list.length > 0 && <Txt t="small13" tone="muted">Not in your data yet: {list.join(', ')}</Txt>;

  const renderPart = (p: AssistantPart, i: number) => {
    if (p.status === 'unavailable') {
      return <Labelled key={i} label={sourceLabel(p)}><Txt t="body14" tone="muted">{unavailableText(p)}</Txt></Labelled>;
    }
    if (p.agent === 'focus') {
      // The first label already says that what follows is the student's own data.
      const [first, ...rest] = p.sections;
      const own = first?.kind === 'measured_data';
      return (
        <React.Fragment key={i}>
          <Labelled label={sourceLabel(p)} color="foam">{own ? first.text : null}</Labelled>
          {(own ? rest : p.sections).map((s, k) => (
            s.kind === 'measured_data'
              ? <Labelled key={k} label="From your data" color="foam">{s.text}</Labelled>
              : <Labelled key={k} label="Suggestion" color="sea">{s.text}</Labelled>
          ))}
          {gaps(p.dataGaps)}
        </React.Fragment>
      );
    }
    if (p.agent === 'planner') {
      return (
        <React.Fragment key={i}>
          <Labelled label={sourceLabel(p)} color="foam">{p.text}</Labelled>
          {p.questions?.map((q, k) => <Txt key={k} t="body14" tone="muted">{q}</Txt>)}
        </React.Fragment>
      );
    }
    if (p.kind === 'quiz_suggestion') return <Labelled key={i} label={p.courseName} color="foam">{p.text}</Labelled>;
    return (
      <StudyAnswer
        key={i}
        status={p.answerStatus}
        text={p.text}
        citations={p.citations}
        tagSuffix={p.answerStatus === 'answered' ? p.courseName : undefined}
        onOpenCite={openCite}
        onUpload={() => goUpload(p.courseId)}
      />
    );
  };

  const renderItem = (it: Item) => {
    if (it.role === 'user') return <Bubble key={it.id} mine>{it.text}</Bubble>;
    if (it.role === 'notice') {
      return (
        <ChatNotice
          key={it.id}
          text={it.text}
          buttons={it.retry ? [{ icon: 'redo', label: 'Try again', onPress: () => send(it.retry!) }] : []}
        />
      );
    }
    const r = it.reply;
    const review = r.parts.find(p => p.agent === 'planner' && p.status === 'ok' && p.kind === 'review_tasks') as
      Extract<AssistantPart, { kind: 'review_tasks' }> | undefined;
    // The card with the tasks says it all, unless the planner also asks something.
    const parts = r.parts.filter(p => p !== review || review.tasks.length === 0 || (review.questions?.length ?? 0) > 0);
    const buttons = r.actions
      .map((a, k) => ({ a, key: `${it.id}:${k}`, label: actionLabel(a, r) }))
      .filter((b): b is typeof b & { label: string } => !!b.label);
    return (
      <View key={it.id} style={styles.answer}>
        {parts.length > 0 ? <Bubble>{parts.map(renderPart)}</Bubble>
          : r.parts.length === 0 && (
            <Bubble>{r.notice || "I couldn't find an answer to that. Try asking about your focus, your plan or your notes."}</Bubble>
          )}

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

        {r.nudges.map((n, k) => <Note key={k} icon={NUDGE_ICON[n.code] ?? 'alert'} tone="coral">{n.text}</Note>)}

        {buttons.length > 0 && (
          <View style={styles.actions}>
            {buttons.map(b => (
              <SmallButton key={b.key} kind="secondary" label={b.label} onPress={() => run(b.a, b.key)} busy={acting === b.key} disabled={!!acting} />
            ))}
          </View>
        )}
      </View>
    );
  };

  const canSend = draft.trim().length > 0 && !sending;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: top + 9, paddingHorizontal: side }]}>
        <RoundButton icon="back" label="Back" onPress={() => { if (nav.canGoBack) nav.goBack(); else nav.reset('Study'); }} />
        <OctoReady size={50} />
        <View style={styles.headerText}>
          <Txt t="chat18" numberOfLines={1} accessibilityRole="header">Ask anything</Txt>
          <Txt t="tiny12" tone="muted">Plans, focus and notes. Not saved.</Txt>
        </View>
        {items.length > 0 && (
          <RoundButton icon="trash" label="Clear the chat" onPress={() => { hLight(); setItems([]); }} disabled={sending} />
        )}
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={[styles.thread, { paddingHorizontal: side }]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {items.length === 0 && (
          <MessageCard>
            Ask about your study plan and deadlines, your focus, or anything in your course notes. Tell me about an exam or assignment and I'll offer to add it to your calendar. Nothing is added until you confirm.
          </MessageCard>
        )}
        {items.map(renderItem)}
        {sending && <Waiting />}
      </ScrollView>

      {items.length === 0 && (
        <View style={[styles.chips, { paddingHorizontal: side }]}>
          {SUGGESTIONS.map(q => <Chip key={q} label={q} onPress={() => send(q)} disabled={sending} />)}
        </View>
      )}

      <View style={{ paddingTop: 12, paddingHorizontal: side, paddingBottom: typing ? 12 : nav.hasLiveSession ? bottom + 68 : Math.max(20, bottom - 4) }}>
        <Composer
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask anything…"
          accessibilityLabel="Ask the assistant"
          maxLength={MAX_LEN}
          returnKeyType="send"
          onSubmitEditing={() => send(draft)}
          onSend={() => send(draft)}
          canSend={canSend}
        />
      </View>

      <PageSheet pageRef={viewCite} token={nav.token} onClose={() => setViewCite(null)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen:     { flex: 1 },
  header:     { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerText: { flex: 1, minWidth: 0 },
  thread:     { paddingTop: 20, paddingBottom: 12, gap: 14 },
  answer:     { gap: 10 },
  actions:    { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 10 },
  chips:      { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 10, paddingTop: 12 },
});
