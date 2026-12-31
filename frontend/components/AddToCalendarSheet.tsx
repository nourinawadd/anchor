// "Add to calendar" bottom sheet:
// pick a type (quiz / exam / assignment / custom), a course and a date, then add it as
// a study task (POST /planner/tasks). Used by the Calendar and AI Insights.
import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Button, Field, Pick, Section, SmallRound, Txt } from '../ui';
import BottomSheet from './BottomSheet';
import { MonthGrid, type DayMarks } from './CalendarGrid';
import { createTasks, DEFAULT_TASK_MINUTES, type StudyTask, type TaskKind } from '../api/planner';
import { addDays, parseDay, monthLabel, dayMonth } from '../utils/dates';
import { hLight, hSelection, hSuccess } from '../utils/haptics';

// "Custom" has no kind of its own: it's saved as a STUDY task under the name typed.
type TypeId = 'QUIZ' | 'EXAM' | 'ASSIGNMENT' | 'CUSTOM';
const TYPES: { id: TypeId; kind: TaskKind; label: string }[] = [
  { id: 'QUIZ',       kind: 'QUIZ',       label: 'Quiz' },
  { id: 'EXAM',       kind: 'EXAM',       label: 'Exam' },
  { id: 'ASSIGNMENT', kind: 'ASSIGNMENT', label: 'Assignment' },
  { id: 'CUSTOM',     kind: 'STUDY',      label: 'Custom' },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  onAdded: (task: StudyTask) => void;
  token: string | null;
  categories: { id: string; name: string }[];
  today: string;                              // YYYY-MM-DD
  marks?: (dateStr: string) => DayMarks;      // due / planned markers on the grid
};

export default function AddToCalendarSheet({ visible, onClose, onAdded, token, categories, today, marks }: Props) {
  const [typeId,   setTypeId]   = useState<TypeId>('QUIZ');
  const [name,     setName]     = useState('');
  const [courseId, setCourseId] = useState<string | null>(categories[0]?.id ?? null);
  const [date,     setDate]     = useState(addDays(today, 1));
  const [view,     setView]     = useState(() => { const d = parseDay(addDays(today, 1)); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [busy,     setBusy]     = useState(false);

  // Fresh form each time it opens.
  useEffect(() => {
    if (!visible) return;
    const tomorrow = addDays(today, 1);
    const d = parseDay(tomorrow);
    setTypeId('QUIZ');
    setName('');
    setCourseId(categories[0]?.id ?? null);
    setDate(tomorrow);
    setView({ y: d.getFullYear(), m: d.getMonth() });
    setBusy(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const course   = categories.find(c => c.id === courseId) ?? null;
  const type     = TYPES.find(t => t.id === typeId)!;
  const kind     = type.kind;
  const custom   = typeId === 'CUSTOM';
  const title    = custom
    ? name.trim()
    : course ? `${course.name} ${type.label.toLowerCase()}` : type.label;
  const canAdd   = !!course && !busy && title.length > 0;

  // Months before the current one have nothing to pick.
  const t = parseDay(today);
  const atFirstMonth = view.y === t.getFullYear() && view.m === t.getMonth();
  const shiftMonth = (n: number) => {
    hSelection();
    setView(v => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  };

  const add = async () => {
    if (!course || !canAdd) return;
    setBusy(true);
    try {
      const res = await createTasks([{
        title,
        categoryId:       course.id,
        kind,
        deadline:         date,
        difficulty:       2,
        estimatedMinutes: DEFAULT_TASK_MINUTES[kind],
        source:           'MANUAL',
      }], token);
      hSuccess();
      onAdded(res.tasks[0]);
      onClose();
    } catch (e: any) {
      Alert.alert("Couldn't add it", e?.message || 'Please try again.');
      setBusy(false);
    }
  };

  const what = custom ? title || 'custom' : type.label.toLowerCase();

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Add to calendar">
      <Section title="Type">
        <View style={styles.types}>
          {TYPES.map(o => (
            <Pick key={o.id} label={o.label} on={o.id === typeId} onPress={() => { hSelection(); setTypeId(o.id); }} />
          ))}
        </View>
      </Section>
      {custom && (
        <Field
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Lab report or Presentation"
          maxLength={80}
          returnKeyType="done"
          autoFocus
        />
      )}

      <Section title="Course">
        {categories.length === 0 ? (
          <Txt t="small13" tone="muted">Add a category on New Session first, then add its quizzes and exams here.</Txt>
        ) : (
          <View style={styles.courses}>
            {categories.map(o => (
              <View key={o.id} style={styles.course}>
                <Pick label={o.name} on={o.id === courseId} onPress={() => { hSelection(); setCourseId(o.id); }} />
              </View>
            ))}
          </View>
        )}
      </Section>

      <Section title="Date" gap={4}>
        <View style={styles.monthNav}>
          <SmallRound icon="back" label="Previous month" onPress={() => shiftMonth(-1)} disabled={atFirstMonth} />
          <Txt t="body15" center style={styles.month}>{monthLabel(view.y, view.m)}</Txt>
          <SmallRound icon="next" label="Next month" onPress={() => shiftMonth(1)} />
        </View>
        <MonthGrid
          year={view.y}
          month={view.m}
          today={today}
          selected={date}
          minDate={today}
          marks={marks}
          onPick={d => { hSelection(); setDate(d); }}
        />
      </Section>

      <Button
        label={`Add ${what}, ${dayMonth(date)}`}
        onPress={() => { hLight(); add(); }}
        busy={busy}
        disabled={!canAdd && !busy}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // Two equal columns, 8 apart.
  courses: { flexDirection: 'row', flexWrap: 'wrap', margin: -4 },
  course:  { width: '50%', padding: 4 },
  monthNav: { flexDirection: 'row', alignItems: 'center' },
  month:    { flex: 1 },
});
