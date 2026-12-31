// frontend/components/TaskConfirmCard.tsx
// The assistant read tasks from a message ("I have a quiz Friday at 8 pm").
// They're NOT saved until the student taps Add: the AI can misread a date, and
// this confirmation is a product requirement (docs/study-frontend.md §6).
// Edit opens the usual review screen instead.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Bubble, Button, Txt, useUI } from '../ui';
import { hLight, hSuccess } from '../utils/haptics';
import { fullDay } from '../utils/dates';
import { clockText } from '../utils/clock';
import { KIND_LABEL } from '../utils/plan';
import { createTasks, previewPlan, type DraftTask } from '../api/planner';
import type { SessionCategory } from '../store/user';

type Props = {
  tasks: DraftTask[];
  categories: SessionCategory[];
  token: string | null;
  onEdit: () => void;
  onPlanReady: () => void;   // → PlanPreview
  onAuthError: () => void;
};

export default function TaskConfirmCard({ tasks, categories, token, onEdit, onPlanReady, onAuthError }: Props) {
  const c = useUI();
  const [state, setState] = useState<'idle' | 'saving' | 'added' | 'planning'>('idle');
  const [error, setError] = useState<string | null>(null);

  const nameOf = (id: string | null) => categories.find(x => x.id === id)?.name ?? null;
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

  const added = state === 'added' || state === 'planning';
  const one = tasks.length === 1;

  return (
    <Bubble>
      <Txt t="body15" style={st.ask}>
        {added ? 'Added to your calendar' : `Do you want me to add ${one ? 'this' : 'these'}?`}
      </Txt>

      <View style={[st.frame, { borderColor: c.line, backgroundColor: c.glass }]}>
        {tasks.map((t, i) => {
          const subject = nameOf(t.categoryId);
          return (
            <View key={i}>
              <Txt t="body15" numberOfLines={2}>{t.title}</Txt>
              <Txt t="small13" tone="muted">
                {KIND_LABEL[t.kind] ?? t.kind}, {fullDay(t.deadline)}{t.deadlineTime ? `, ${clockText(t.deadlineTime)}` : ''}
              </Txt>
              <Txt t="small13" tone={subject ? 'muted' : 'danger'}>
                {subject ?? `Pick a subject${t.courseName ? ` (I read “${t.courseName}”)` : ''}`}
              </Txt>
            </View>
          );
        })}

        {error && <Txt t="small13" tone="danger">{error}</Txt>}

        {added ? (
          <>
            <Txt t="body15">Want a study plan for {one ? 'it' : 'them'}?</Txt>
            <Button height={44} label="Make a study plan" onPress={makePlan} busy={state === 'planning'} />
          </>
        ) : (
          <>
            {missingSubject && <Txt t="small13" tone="muted">Pick a subject for each task in Edit before adding.</Txt>}
            <View style={st.pair}>
              <Button height={44} kind="secondary" label="Edit" onPress={() => { hLight(); onEdit(); }} disabled={state === 'saving'} style={st.half} />
              <Button height={44} label="Add" accessibilityLabel="Add to calendar" onPress={add} busy={state === 'saving'} disabled={missingSubject} style={st.half} />
            </View>
          </>
        )}
      </View>
    </Bubble>
  );
}

const st = StyleSheet.create({
  ask:   { lineHeight: 21 },
  frame: { gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderRadius: 16 },
  pair:  { flexDirection: 'row', gap: 10 },
  half:  { flex: 1 },
});
