// frontend/components/TaskConfirmCard.tsx
// The assistant read tasks from a message ("I have a quiz Friday at 8 pm").
// They're NOT saved until the student taps Add to calendar — the AI can
// misread a date, and this confirmation is a product requirement
// (docs/study-frontend.md §6). Edit opens the usual review screen instead.
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ui } from '../constants/theme';
import { GlassButton } from './Glass';
import { hLight, hSuccess } from '../utils/haptics';
import { longDay } from '../utils/dates';
import { clockText } from '../utils/clock';
import { createTasks, previewPlan, type DraftTask, type TaskKind } from '../api/planner';
import type { SessionCategory } from '../store/user';

const C = ui.color;
const KIND_LABEL: Record<TaskKind, string> = { EXAM: 'Exam', QUIZ: 'Quiz', ASSIGNMENT: 'Assignment', STUDY: 'Study' };

type Props = {
  tasks: DraftTask[];
  categories: SessionCategory[];
  token: string | null;
  onEdit: () => void;
  onPlanReady: () => void;   // → PlanPreview
  onAuthError: () => void;
};

export default function TaskConfirmCard({ tasks, categories, token, onEdit, onPlanReady, onAuthError }: Props) {
  const [state, setState] = useState<'idle' | 'saving' | 'added' | 'planning'>('idle');
  const [error, setError] = useState<string | null>(null);

  const nameOf = (id: string | null) => categories.find(c => c.id === id)?.name ?? null;
  const missingSubject = tasks.some(t => !t.categoryId || !nameOf(t.categoryId));

  const add = async () => {
    if (state !== 'idle' || missingSubject) return;
    hLight();
    setState('saving');
    setError(null);
    try {
      await createTasks(tasks.map(t => ({
        title: t.title, categoryId: t.categoryId!, kind: t.kind,
        deadline: t.deadline, deadlineTime: t.deadlineTime,
        difficulty: t.difficulty, estimatedMinutes: t.estimatedMinutes, source: 'AI',
      })), token);
      hSuccess();
      setState('added');
    } catch (e: any) {
      if (e?.status === 401) return onAuthError();
      setState('idle');
      setError(
        e?.status === 400 ? `${e.message || 'Something in these tasks needs fixing'}. Tap Edit to fix it.`
        : e?.status === 409 ? (e.message || 'You have too many open tasks.')
        : e?.status === 429 ? 'Slow down — try again in a minute.'
        : (e?.message || "Couldn't add them. Please try again."),
      );
    }
  };

  const makePlan = async () => {
    if (state !== 'added') return;
    hLight();
    setState('planning');
    try {
      await previewPlan(token);
      onPlanReady();
    } catch (e: any) {
      if (e?.status === 401) return onAuthError();
      setState('added');
      setError(e?.message || "Couldn't make a plan right now.");
    }
  };

  return (
    <View style={st.card}>
      <View style={st.top}>
        <Ionicons name="calendar-outline" size={16} color={C.plan.text} />
        <Text style={st.title}>{state === 'added' || state === 'planning' ? 'Added to your calendar' : 'Add to your calendar?'}</Text>
      </View>

      {tasks.map((t, i) => {
        const subject = nameOf(t.categoryId);
        return (
          <View key={i} style={st.task}>
            <Text style={st.taskTitle} numberOfLines={2}>{t.title}</Text>
            <Text style={st.taskMeta}>
              {KIND_LABEL[t.kind] ?? t.kind} · {longDay(t.deadline)}{t.deadlineTime ? ` · ${clockText(t.deadlineTime)}` : ''}
            </Text>
            <Text style={[st.taskMeta, !subject && st.warn]}>
              {subject ?? `Pick a subject${t.courseName ? ` (I read “${t.courseName}”)` : ''}`}
            </Text>
          </View>
        );
      })}

      {error && <Text style={st.error}>{error}</Text>}

      {state === 'added' || state === 'planning' ? (
        <>
          <Text style={st.ask}>Want a study plan for {tasks.length === 1 ? 'it' : 'them'}?</Text>
          <GlassButton style={st.primary} onPress={makePlan} disabled={state === 'planning'}>
            {state === 'planning' ? <ActivityIndicator color={C.onDark} /> : <Text style={st.primaryText}>Make a study plan</Text>}
          </GlassButton>
        </>
      ) : (
        <>
          {missingSubject && <Text style={st.hint}>Pick a subject for each task in Edit before adding.</Text>}
          <View style={st.row}>
            <TouchableOpacity style={st.outline} onPress={() => { hLight(); onEdit(); }} disabled={state === 'saving'}>
              <Text style={st.outlineText}>Edit</Text>
            </TouchableOpacity>
            <GlassButton
              style={[st.primary, st.flex, (missingSubject || state === 'saving') && st.off]}
              onPress={add}
              disabled={missingSubject || state === 'saving'}
            >
              {state === 'saving' ? <ActivityIndicator color={C.onDark} /> : <Text style={st.primaryText}>Add to calendar</Text>}
            </GlassButton>
          </View>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    alignSelf: 'stretch', gap: ui.space.lg, padding: ui.space.xxl, borderRadius: ui.radius.xxl,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.plan.border,
  },
  top:   { flexDirection: 'row', alignItems: 'center', gap: ui.space.sm },
  title: { ...ui.type.itemTitle, color: C.ink },

  task:      { gap: 2, padding: ui.space.lg, borderRadius: ui.radius.md, backgroundColor: C.surfaceSunk },
  taskTitle: { fontSize: 14, fontWeight: '600', color: C.ink },
  taskMeta:  { ...ui.type.caption, color: C.textMuted },
  warn:      { color: C.due.icon, fontWeight: '600' },

  error: { ...ui.type.bodySm, color: C.danger.solid },
  hint:  { ...ui.type.caption, color: C.textMuted },
  ask:   { ...ui.type.bodySm, color: C.ink },

  row:  { flexDirection: 'row', gap: ui.space.md },
  flex: { flex: 1 },
  outline: {
    height: 42, paddingHorizontal: ui.space.l3, borderRadius: ui.radius.pill,
    borderWidth: 1, borderColor: C.ink, alignItems: 'center', justifyContent: 'center',
  },
  outlineText: { ...ui.type.buttonSm, color: C.ink },
  primary: {
    height: 42, paddingHorizontal: ui.space.l3, borderRadius: ui.radius.pill, backgroundColor: C.inkStrong,
    alignItems: 'center', justifyContent: 'center',
  },
  primaryText: { fontSize: 13, fontWeight: '600', color: C.onDark },
  off: { opacity: 0.5 },
});
