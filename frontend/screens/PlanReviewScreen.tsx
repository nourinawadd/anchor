// frontend/screens/PlanReviewScreen.tsx
// Step 2 of 3 of "Plan my study": check the tasks the AI read (or add them by
// hand), then "Make my plan": POST /planner/tasks, then POST /planner/preview →
// the draft (PlanPreview).
// With reviewMode=saved (from PlanPreview's "Edit tasks") it edits the user's open
// tasks instead: changed ones are PATCHed, removed ones deleted, new ones added.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import BottomBar from '../components/BottomBar';
import BottomSheet from '../components/BottomSheet';
import { MonthPicker, monthOf } from '../components/CalendarGrid';
import { AddButton, Button, Card, GUTTER, Icon, Note, Pick, SmallRound, SubHeader, Txt, type as text, useUI, Spinner } from '../ui';
import { useResponsive } from '../utils/responsive';
import { toDateStr } from '../store/sessions';
import {
  createTasks, previewPlan, listTasks, updateTask, deleteTask, DEFAULT_TASK_MINUTES,
  type DraftTask, type TaskKind, type NewTask, type StudyTask,
} from '../api/planner';
import { addDays, shortDayMonth } from '../utils/dates';
import { formatMinutes } from '../utils/sessionSetup';
import { hLight, hSelection } from '../utils/haptics';
import { useScreenEvents } from '../utils/screenEvents';

const KINDS: { kind: TaskKind; label: string }[] = [
  { kind: 'EXAM', label: 'Exam' }, { kind: 'QUIZ', label: 'Quiz' },
  { kind: 'ASSIGNMENT', label: 'Assignment' }, { kind: 'STUDY', label: 'Study' },
];
const LEVELS: { value: 1 | 2 | 3; label: string }[] = [
  { value: 1, label: 'Easy' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Hard' },
];
const STEP_MIN = 15;
const MIN_MIN  = 15;
const MAX_MIN  = 6000;

type TaskCard = DraftTask & {
  key: string;
  source: 'AI' | 'MANUAL';
  timeTouched: boolean;   // hides "Suggested, change if needed" once edited
  error?: string;         // the server's message for this card
  id?: string;            // a saved task (edit mode)
  orig?: NewTask;         // its saved fields, to send only what changed
};

/** The fields the server stores, for diffing a saved task. */
const fieldsOf = (c: TaskCard): NewTask => ({
  title: c.title.trim(), categoryId: c.categoryId ?? '', kind: c.kind,
  deadline: c.deadline, deadlineTime: c.deadlineTime, difficulty: c.difficulty,
  estimatedMinutes: c.estimatedMinutes,
});

const cardFromTask = (t: StudyTask): TaskCard => {
  const card: TaskCard = {
    key: `s${t.id}`, id: t.id,
    title: t.title, kind: t.kind, deadline: t.deadline, deadlineTime: t.deadlineTime,
    difficulty: t.difficulty, estimatedMinutes: t.estimatedMinutes,
    categoryId: t.categoryId, courseName: '', estimateSource: 'user',
    source: t.source, timeTouched: true,
  };
  return { ...card, orig: fieldsOf(card) };
};

function parseJSON<T>(raw: string | undefined, fallback: T): T {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

export default function PlanReviewScreen({ nav }: { nav: NavProps }) {
  const colors = useUI();
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];
  const today = toDateStr(new Date());

  const blankCard = (): TaskCard => ({
    key: `c${Date.now()}${Math.random()}`,
    title: '', kind: 'EXAM', deadline: addDays(today, 1), deadlineTime: null,
    difficulty: 2, estimatedMinutes: DEFAULT_TASK_MINUTES.EXAM,
    categoryId: categories[0]?.id ?? null, courseName: '', estimateSource: 'default',
    source: 'MANUAL', timeTouched: false,
  });

  // The tasks exist on the server: opened to edit them, or saved here and the user came back from the plan.
  const [savedMode, setSavedMode] = useState(nav.params.reviewMode === 'saved');

  // From P2: the AI's draft tasks (or none for "Add manually"), its questions and notice.
  // In saved mode the cards load from the server below.
  const [cards, setCards] = useState<TaskCard[]>(() => {
    if (savedMode) return [];
    const drafts = parseJSON<DraftTask[]>(nav.params.draftTasks, []);
    if (drafts.length === 0) return [blankCard()];
    return drafts.map((t, i) => ({
      ...t,
      key: `d${i}`,
      deadline: t.deadline < today ? today : t.deadline,
      source: 'AI' as const,
      timeTouched: false,
    }));
  });
  const questions = useMemo(
    () => (savedMode ? [] : parseJSON<string[]>(nav.params.draftQuestions, [])),
    [savedMode, nav.params.draftQuestions],
  );
  const notice = savedMode ? '' : (nav.params.draftNotice || '');

  const [loadingSaved, setLoadingSaved] = useState(savedMode);
  const [removedIds,   setRemovedIds]   = useState<string[]>([]);

  useEffect(() => {
    if (!savedMode) return;
    listTasks(nav.token)
      .then(res => setCards(res.tasks.map(cardFromTask)))
      .catch((e: any) => {
        if (e?.status === 401) { nav.signOut(); return; }
        Alert.alert("Couldn't load your tasks", e?.message || 'Please try again.');
      })
      .finally(() => setLoadingSaved(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedMode]);

  const [busy,      setBusy]      = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);   // tasks saved; a retry only rebuilds the plan
  useScreenEvents({
    onHidden: () => {
      if (savedMode || !savedOnce) return;
      setLoadingSaved(true);
      setSavedMode(true);
    },
  });
  const [dateFor,   setDateFor]   = useState<string | null>(null);
  const [view,      setView]      = useState(() => monthOf(today));

  const update = (key: string, patch: Partial<TaskCard>) =>
    setCards(cs => cs.map(c => (c.key === key ? { ...c, ...patch, error: undefined } : c)));

  const cycleSubject = (c: TaskCard) => {
    if (categories.length === 0) return;
    hSelection();
    const i = categories.findIndex(x => x.id === c.categoryId);
    update(c.key, { categoryId: categories[(i + 1) % categories.length].id });
  };

  const cycleKind = (c: TaskCard) => {
    hSelection();
    const i = KINDS.findIndex(k => k.kind === c.kind);
    const next = KINDS[(i + 1) % KINDS.length].kind;
    // An untouched default estimate follows the new type.
    update(c.key, {
      kind: next,
      ...(c.estimateSource === 'default' && !c.timeTouched ? { estimatedMinutes: DEFAULT_TASK_MINUTES[next] } : {}),
    });
  };

  const stepTime = (c: TaskCard, dir: 1 | -1) => {
    hSelection();
    const next = Math.min(MAX_MIN, Math.max(MIN_MIN, c.estimatedMinutes + dir * STEP_MIN));
    update(c.key, { estimatedMinutes: next, timeTouched: true });
  };

  const openDate = (c: TaskCard) => {
    hLight();
    setView(monthOf(c.deadline));
    setDateFor(c.key);
  };

  const removeCard = (c: TaskCard) => {
    hLight();
    setCards(cs => cs.filter(x => x.key !== c.key));
    if (c.id) setRemovedIds(ids => [...ids, c.id!]);   // deleted on "Make my plan"
  };
  const addCard    = () => { hLight(); setCards(cs => [...cs, blankCard()]); };

  // Every card needs a title and a subject.
  const missingSubject = cards.filter(c => !c.categoryId).length;
  const missingTitle   = cards.filter(c => !c.title.trim()).length;
  const blocked = loadingSaved || cards.length === 0 || missingSubject > 0 || missingTitle > 0;
  const makeLabel =
    cards.length === 0 ? 'Add a task first'
    : missingSubject > 0 ? `Pick a subject for ${missingSubject} task${missingSubject === 1 ? '' : 's'}`
    : missingTitle > 0 ? `Name ${missingTitle} task${missingTitle === 1 ? '' : 's'}`
    : 'Make my plan';

  const makePlan = async () => {
    if (blocked || busy) return;
    hLight();
    setBusy(true);
    try {
      if (savedMode) {
        // Apply only the edits; each saved task is updated where it is.
        for (const id of removedIds) await deleteTask(id, nav.token).catch(() => {});
        setRemovedIds([]);
        for (const c of cards.filter(x => x.id && x.orig)) {
          const now = fieldsOf(c);
          const patch: Partial<NewTask> = {};
          (Object.keys(now) as (keyof NewTask)[]).forEach(k => {
            if (now[k] !== c.orig![k]) (patch as any)[k] = now[k];
          });
          if (Object.keys(patch).length) {
            try {
              await updateTask(c.id!, patch, nav.token);
              setCards(cs => cs.map(x => (x.key === c.key ? { ...x, orig: now } : x)));
            } catch (e: any) {
              if (e?.status === 400) {
                setCards(cs => cs.map(x => (x.key === c.key ? { ...x, error: sentence(String(e.message).replace(/^task\./, '')) } : x)));
                return;
              }
              throw e;
            }
          }
        }
        const fresh = cards.filter(x => !x.id);
        if (fresh.length) {
          const res = await createTasks(fresh.map(c => ({ ...fieldsOf(c), categoryId: c.categoryId!, source: c.source })), nav.token);
          // They're saved now: keep them as saved cards so a retry doesn't add them again.
          setCards(cs => [...cs.filter(x => x.id), ...res.tasks.map(cardFromTask)]);
        }
      } else if (!savedOnce) {
        const tasks: NewTask[] = cards.map(c => ({
          title:            c.title.trim(),
          categoryId:       c.categoryId!,
          kind:             c.kind,
          deadline:         c.deadline,
          deadlineTime:     c.deadlineTime,
          difficulty:       c.difficulty,
          estimatedMinutes: c.estimatedMinutes,
          source:           c.source,
        }));
        await createTasks(tasks, nav.token);
        setSavedOnce(true);
      }
      await previewPlan(nav.token);
      if (savedMode) nav.backTo('PlanPreview');
      else nav.navigate('PlanPreview');
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      const msg: string = e?.message || 'Something went wrong. Please try again.';
      // Validation messages name the card: "tasks[1].deadline must not be in the past".
      const m = /tasks\[(\d+)\]\.?(.*)$/.exec(msg);
      if (e?.status === 400 && m && cards[Number(m[1])]) {
        const key = cards[Number(m[1])].key;
        setCards(cs => cs.map(c => (c.key === key ? { ...c, error: sentence(m[2] || msg) } : c)));
      } else {
        Alert.alert(
          savedOnce ? 'Tasks saved, plan not ready' : "Couldn't make your plan",
          e?.status === 429 ? 'Slow down — try again in a minute.' : msg,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const dateCard = cards.find(c => c.key === dateFor) ?? null;

  const renderCard = (c: TaskCard) => {
    const subject = categories.find(x => x.id === c.categoryId);
    const missing = !subject;
    const error = c.error
      ?? (missing ? (c.courseName ? `The AI read “${c.courseName}”. Pick a subject.` : 'Pick a subject.') : null);
    return (
      <Card key={c.key} style={error ? { borderColor: colors.danger } : undefined}>
        <View style={styles.task}>
          <View style={styles.taskTop}>
            <TextInput
              style={[text.body16, styles.name, { color: colors.ink }]}
              value={c.title}
              onChangeText={v => update(c.key, { title: v })}
              placeholder="Task name, e.g. Physics quiz"
              placeholderTextColor={colors.muted}
              keyboardAppearance={colors.night ? 'dark' : 'light'}
              selectionColor={colors.primary}
              maxFontSizeMultiplier={1.3}
              maxLength={100}
              multiline
              accessibilityLabel="Task name"
            />
            <SmallRound icon="x" label={`Remove ${c.title || 'task'}`} onPress={() => removeCard(c)} />
          </View>

          <View style={styles.pair}>
            <Value
              label="Subject"
              value={subject?.name ?? (categories.length ? 'Pick one' : 'No subjects')}
              error={missing}
              onPress={() => cycleSubject(c)}
              accessibilityLabel="Change subject"
              accessibilityHint="Tap to go to the next subject"
            />
            <Value
              label="Type"
              value={KINDS.find(k => k.kind === c.kind)!.label}
              onPress={() => cycleKind(c)}
              accessibilityLabel="Change type"
            />
          </View>
          <View style={styles.pair}>
            <Value label="Deadline" value={shortDayMonth(c.deadline)} onPress={() => openDate(c)} accessibilityLabel="Change deadline" />
            <View style={styles.field}>
              <Txt t="tiny12" tone="muted">Study time</Txt>
              <View style={[styles.box, styles.time, { borderColor: colors.line, backgroundColor: colors.solid }]}>
                <TimeStep icon="minus" label="Less time" onPress={() => stepTime(c, -1)} disabled={c.estimatedMinutes <= MIN_MIN} />
                <Txt t="body14" center numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.timeText}>
                  {formatMinutes(c.estimatedMinutes)}
                </Txt>
                <TimeStep icon="plus" label="More time" onPress={() => stepTime(c, 1)} disabled={c.estimatedMinutes >= MAX_MIN} />
              </View>
            </View>
          </View>

          <View style={styles.difficulty}>
            <Txt t="tiny12" tone="muted">Difficulty</Txt>
            <View style={styles.levels}>
              {LEVELS.map(l => (
                <Pick
                  key={l.value}
                  label={l.label}
                  on={c.difficulty === l.value}
                  onPress={() => { hSelection(); update(c.key, { difficulty: l.value }); }}
                  style={styles.level}
                />
              ))}
            </View>
          </View>

          {error
            ? <Txt t="small13" tone="danger">{error}</Txt>
            : c.estimateSource === 'default' && !c.timeTouched && (
              <Txt t="tiny12" tone="muted">Suggested study time, change if needed.</Txt>
            )}
        </View>
      </Card>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: 12 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SubHeader small="Step 2 of 3" title={savedMode ? 'Edit your tasks' : 'Check your tasks'} onBack={nav.goBack} top={top} />
        <View style={styles.column}>
          {!!notice && <Note icon="info">{notice}</Note>}
          {questions.map((q, i) => <Note key={i} icon="bulb" tone="sea">{q}</Note>)}

          {loadingSaved && <Spinner style={styles.loading} />}
          {cards.map(renderCard)}

          <AddButton label="Add task" onPress={addCard} disabled={busy} corner={18} />
        </View>
      </ScrollView>

      <BottomBar>
        <Button label={makeLabel} onPress={makePlan} busy={busy} busyLabel="Making your plan…" disabled={blocked} />
      </BottomBar>

      <BottomSheet visible={!!dateCard} onClose={() => setDateFor(null)} title="Deadline">
        {dateCard && (
          <MonthPicker
            view={view}
            onView={v => { hSelection(); setView(v); }}
            today={today}
            selected={dateCard.deadline}
            onPick={d => { hSelection(); update(dateCard.key, { deadline: d }); setDateFor(null); }}
          />
        )}
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

/** A value of a task in a 44 pt box, with its name over it. A tap changes it. */
function Value({ label, value, error, onPress, accessibilityLabel, accessibilityHint }: {
  label: string; value: string; error?: boolean; onPress: () => void; accessibilityLabel: string; accessibilityHint?: string;
}) {
  const c = useUI();
  return (
    <View style={styles.field}>
      <Txt t="tiny12" tone="muted">{label}</Txt>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: value }}
        accessibilityHint={accessibilityHint}
        style={({ pressed }) => [styles.box, styles.value, { borderColor: error ? c.danger : c.line, backgroundColor: c.solid, opacity: pressed ? 0.8 : 1 }]}
      >
        <Txt t="body14" tone={error ? 'danger' : 'ink'} numberOfLines={1}>{value}</Txt>
      </Pressable>
    </View>
  );
}

function TimeStep({ icon, label, onPress, disabled }: { icon: 'minus' | 'plus'; label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={{ top: 1, bottom: 1, left: 2, right: 2 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.step, { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }]}
    >
      <Icon name={icon} size={15} />
    </Pressable>
  );
}

/** "deadline must not be in the past" → "Deadline must not be in the past." */
function sentence(s: string): string {
  const t = s.trim();
  if (!t) return t;
  const out = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(out) ? out : `${out}.`;
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  column:  { paddingTop: 16, paddingHorizontal: GUTTER, gap: 14 },
  loading: { paddingVertical: 24 },

  task:    { gap: 12, paddingTop: 8, paddingHorizontal: 16, paddingBottom: 16 },
  taskTop: { flexDirection: 'row', alignItems: 'center', marginRight: -8 },
  // Grows with a long name; one line is 44 high.
  name:    { flex: 1, minHeight: 44, paddingTop: 11, paddingBottom: 11, paddingHorizontal: 0 },

  pair:  { flexDirection: 'row', gap: 10 },
  field: { flex: 1, minWidth: 0, gap: 4 },
  box:   { height: 44, borderWidth: 1, borderRadius: 12 },
  value: { paddingHorizontal: 12, justifyContent: 'center' },
  time:     { flexDirection: 'row', alignItems: 'center' },
  timeText: { flex: 1 },
  step:     { width: 40, height: 42, alignItems: 'center', justifyContent: 'center' },

  difficulty: { gap: 4 },
  levels:     { flexDirection: 'row', gap: 8 },
  level:      { flex: 1, paddingHorizontal: 4 },
});
