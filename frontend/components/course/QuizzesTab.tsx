// frontend/components/course/QuizzesTab.tsx
// CourseScreen → Quizzes: quizzes and flashcard sets made from the course
// notes. List, create (5–20 s), delete. See docs/study-frontend.md §5.
// Opening a set goes through onOpenSet (QuizScreen).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Alert } from 'react-native';
import { Button, Card, Field, Note, Segmented, StepperRow, Txt } from '../../ui';
import BottomSheet from '../BottomSheet';
import { hLight, hSelection, hSuccess } from '../../utils/haptics';
import { listSets, createSet, deleteSet, type SetKind, type StudySetSummary } from '../../api/study';
import { ItemRow, Empty, LoadError, Loading, confirmDelete, plural } from './shared';
import { useScreenEvents } from '../../utils/screenEvents';

const MIN_COUNT = 3, MAX_COUNT = 15, DEFAULT_COUNT = 5;
const KINDS: { id: SetKind; label: string }[] = [{ id: 'quiz', label: 'Quiz' }, { id: 'flashcards', label: 'Flashcards' }];

// Per course, the last set the server made about a weak topic. Kept outside the
// tab: a new set opens at once, and the note shows on the way back.
const weakSets = new Map<string, string>();

type Props = {
  courseId: string;               // study course id
  token: string | null;
  onAuthError: () => void;
  onNeedMaterials: () => void;    // → Materials tab
  onOpenSet?: (setId: string) => void;
};

const metaOf = (x: StudySetSummary) => {
  // The topic, unless the title already says it.
  const topic = x.topic && !x.title.toLowerCase().includes(x.topic.toLowerCase()) ? x.topic : null;
  const size = x.kind === 'quiz' ? plural(x.count, 'question') : plural(x.count, 'card');
  const best = x.bestScore ? `best ${x.bestScore.correct} of ${x.bestScore.total}`
    : x.kind === 'quiz' ? 'not taken yet' : 'not studied yet';
  return [topic, size, best].filter(Boolean).join(', ');
};

export default function QuizzesTab({ courseId, token, onAuthError, onNeedMaterials, onOpenSet }: Props) {
  const [sets,      setSets]      = useState<StudySetSummary[] | null>(null);
  const [error,     setError]     = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [kind,      setKind]      = useState<SetKind>('quiz');
  const [topic,     setTopic]     = useState('');
  const [count,     setCount]     = useState(DEFAULT_COUNT);
  const [creating,  setCreating]  = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const load = useCallback(async () => {
    setError(false);
    try {
      const { sets } = await listSets(courseId, token);
      if (alive.current) setSets(sets);
    } catch (e: any) {
      if (e?.status === 401) return onAuthError();
      if (alive.current) setError(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, token]);

  useEffect(() => { load(); }, [load]);
  useScreenEvents({ onReturn: load });

  const openSheet = (k: SetKind) => { setKind(k); setTopic(''); setCount(DEFAULT_COUNT); setSheetOpen(true); };

  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const t = topic.trim();
      const { set, usedWeakTopic } = await createSet(courseId, { kind, count, ...(t ? { topic: t } : {}) }, token);
      if (!alive.current) return;
      hSuccess();
      setSheetOpen(false);
      if (usedWeakTopic) weakSets.set(courseId, set.id); else weakSets.delete(courseId);
      setSets(list => [{
        id: set.id, kind: set.kind, title: set.title, topic: set.topic, createdAt: set.createdAt,
        attempts: set.attempts, bestScore: set.bestScore,
        count: (set.questions ?? set.cards ?? []).length,
      }, ...(list ?? [])]);
      onOpenSet?.(set.id);
    } catch (e: any) {
      if (e?.status === 401) return onAuthError();
      if (e?.code === 'NO_MATERIALS') {
        setSheetOpen(false);
        Alert.alert('Upload notes first', 'Quizzes and flashcards are made from your notes.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Upload notes', onPress: onNeedMaterials },
        ]);
      } else if (e?.code === 'TOPIC_NOT_FOUND') {
        Alert.alert("Couldn't find that topic in your notes", 'Try another topic, or leave it empty.');
      } else if (e?.code === 'DAILY_LIMIT') {
        Alert.alert("You've reached today's AI limit", 'Please try again tomorrow.');
      } else {
        Alert.alert("Couldn't make it right now", e?.message || 'Please try again later.');
      }
    } finally {
      if (alive.current) setCreating(false);
    }
  };

  const remove = (x: StudySetSummary) => confirmDelete(
    `Delete "${x.title}"?`,
    x.kind === 'quiz' ? 'This quiz and its scores will be removed.' : 'These flashcards and their scores will be removed.',
    async () => {
      await deleteSet(x.id, token);
      if (alive.current) setSets(list => list?.filter(y => y.id !== x.id) ?? list);
    },
  );

  const what = kind === 'quiz' ? 'quiz' : 'flashcards';
  const weak = sets?.find(x => x.id === weakSets.get(courseId));

  return (
    <>
      <View style={st.pair}>
        <Button icon="quiz" label="New quiz" onPress={() => { hLight(); openSheet('quiz'); }} style={st.half} />
        <Button kind="secondary" icon="cards" label="Flashcards" onPress={() => { hLight(); openSheet('flashcards'); }} style={st.half} />
      </View>

      {sets === null && !error && <Loading />}
      {error && <LoadError text="Couldn't load your quizzes." onRetry={load} />}

      {sets?.length === 0 && (
        <Empty
          title="No quizzes yet"
          text="Make practice questions and flashcards from your uploaded notes. Each one shows the page it came from."
        />
      )}

      {!!sets?.length && (
        <Card>
          {sets.map((x, i) => (
            <ItemRow
              key={x.id}
              first={i === 0}
              icon={x.kind === 'quiz' ? 'quiz' : 'cards'}
              title={x.title}
              detail={metaOf(x)}
              onPress={onOpenSet && (() => onOpenSet(x.id))}
              onDelete={() => remove(x)}
            />
          ))}
        </Card>
      )}

      {weak && <Note icon="bulb">{`“${weak.topic ?? weak.title}” was added because you found it hard.`}</Note>}

      <BottomSheet visible={sheetOpen} onClose={() => { if (!creating) setSheetOpen(false); }} title={kind === 'quiz' ? 'New quiz' : 'New flashcards'}>
        <Segmented items={KINDS} value={kind} onChange={k => { if (!creating) { hSelection(); setKind(k); } }} />

        <View style={st.topic}>
          <Field
            label="Topic (optional)"
            value={topic}
            onChangeText={setTopic}
            maxLength={80}
            editable={!creating}
            placeholder="e.g. SQL joins"
            returnKeyType="done"
          />
          <Txt t="tiny12" tone="muted">Leave it empty to cover the whole course, or a topic you found hard.</Txt>
        </View>

        <Card>
          <StepperRow
            first
            label={kind === 'quiz' ? 'Questions' : 'Cards'}
            value={String(count)}
            onLess={() => { hLight(); setCount(n => Math.max(MIN_COUNT, n - 1)); }}
            onMore={() => { hLight(); setCount(n => Math.min(MAX_COUNT, n + 1)); }}
            canLess={!creating && count > MIN_COUNT}
            canMore={!creating && count < MAX_COUNT}
          />
        </Card>

        <Button icon="bulb" label={`Make ${what}`} busy={creating} onPress={() => { hLight(); create(); }} />
        {creating && (
          <Txt t="tiny12" tone="muted" center>Making your {what} from your notes… this can take up to 20 seconds.</Txt>
        )}
      </BottomSheet>
    </>
  );
}

const st = StyleSheet.create({
  pair:  { flexDirection: 'row', gap: 12 },
  half:  { flex: 1, paddingHorizontal: 12 },
  topic: { gap: 6 },
});
