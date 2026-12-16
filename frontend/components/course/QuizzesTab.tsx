// frontend/components/course/QuizzesTab.tsx
// CourseScreen → Quizzes: quizzes and flashcard sets made from the course
// notes. List, create (5–20 s), delete. See docs/study-frontend.md §5.
// Opening a set goes through onOpenSet (QuizScreen).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ui } from '../../constants/theme';
import BottomSheet from '../BottomSheet';
import { GlassButton } from '../Glass';
import { hLight, hSelection, hSuccess } from '../../utils/haptics';
import { listSets, createSet, deleteSet, type SetKind, type StudySetSummary } from '../../api/study';
import { Row, Empty, LoadError, Loading, PrimaryButton, confirmDelete, plural, s } from './shared';

const C = ui.color;
const MIN_COUNT = 3, MAX_COUNT = 15, DEFAULT_COUNT = 5;

type Props = {
  courseId: string;               // study course id
  token: string | null;
  onAuthError: () => void;
  onNeedMaterials: () => void;    // → Materials tab
  onOpenSet?: (setId: string) => void;
};

const metaOf = (x: StudySetSummary) => {
  const parts = [x.topic ? `Topic: ${x.topic}` : null];
  if (x.kind === 'quiz') {
    parts.push(plural(x.count, 'question'));
    parts.push(x.bestScore ? `Best ${x.bestScore.correct}/${x.bestScore.total}` : 'Not taken yet');
  } else {
    parts.push(plural(x.count, 'card'));
  }
  return parts.filter(Boolean).join(' · ');
};

export default function QuizzesTab({ courseId, token, onAuthError, onNeedMaterials, onOpenSet }: Props) {
  const [sets,      setSets]      = useState<StudySetSummary[] | null>(null);
  const [error,     setError]     = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [kind,      setKind]      = useState<SetKind>('quiz');
  const [topic,     setTopic]     = useState('');
  const [count,     setCount]     = useState(DEFAULT_COUNT);
  const [creating,  setCreating]  = useState(false);
  const [weakNote,  setWeakNote]  = useState(false);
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

  const openSheet = (k: SetKind) => { setKind(k); setTopic(''); setCount(DEFAULT_COUNT); setSheetOpen(true); };

  const create = async () => {
    if (creating) return;
    setCreating(true);
    setWeakNote(false);
    try {
      const t = topic.trim();
      const { set, usedWeakTopic } = await createSet(courseId, { kind, count, ...(t ? { topic: t } : {}) }, token);
      if (!alive.current) return;
      hSuccess();
      setSheetOpen(false);
      setWeakNote(usedWeakTopic);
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
    x.kind === 'quiz' ? 'This quiz and its scores will be removed.' : 'These flashcards will be removed.',
    async () => {
      await deleteSet(x.id, token);
      if (alive.current) setSets(list => list?.filter(y => y.id !== x.id) ?? list);
    },
  );

  const what = kind === 'quiz' ? 'quiz' : 'flashcards';

  return (
    <>
      <View style={st.btnRow}>
        <PrimaryButton icon="help-circle-outline" label="New quiz" onPress={() => openSheet('quiz')} style={st.half} />
        <PrimaryButton icon="albums-outline" label="Flashcards" onPress={() => openSheet('flashcards')} style={st.half} />
      </View>

      {weakNote && (
        <View style={s.note}>
          <Ionicons name="sparkles-outline" size={16} color={C.plan.text} />
          <Text style={s.noteText}>Focused on a topic you found hard.</Text>
        </View>
      )}

      {sets === null && !error && <Loading />}
      {error && <LoadError text="Couldn't load your quizzes." onRetry={load} />}

      {sets?.length === 0 && (
        <Empty
          icon="sparkles-outline"
          title="No quizzes yet"
          text="Make practice questions and flashcards from your uploaded notes. Each one shows the page it came from."
        />
      )}

      {sets?.map(x => (
        <Row
          key={x.id}
          icon={x.kind === 'quiz' ? 'help-circle-outline' : 'albums-outline'}
          title={x.title}
          meta={metaOf(x)}
          onPress={onOpenSet ? () => onOpenSet(x.id) : undefined}
          onDelete={() => remove(x)}
        />
      ))}

      <BottomSheet visible={sheetOpen} onClose={() => { if (!creating) setSheetOpen(false); }} title={kind === 'quiz' ? 'New quiz' : 'New flashcards'}>
        <View style={st.seg}>
          {(['quiz', 'flashcards'] as SetKind[]).map(k => (
            <GlassButton
              key={k}
              style={[st.segBtn, kind === k && st.segBtnOn]}
              onPress={() => { hSelection(); setKind(k); }}
              disabled={creating}
              accessibilityState={{ selected: kind === k }}
            >
              <Text style={[st.segText, kind === k && st.segTextOn]}>{k === 'quiz' ? 'Quiz' : 'Flashcards'}</Text>
            </GlassButton>
          ))}
        </View>

        <Text style={st.label}>TOPIC (OPTIONAL)</Text>
        <TextInput
          style={st.input}
          value={topic}
          onChangeText={setTopic}
          maxLength={80}
          editable={!creating}
          placeholder="e.g. SQL joins"
          placeholderTextColor={C.textSubtle}
          returnKeyType="done"
          accessibilityLabel="Topic"
        />
        <Text style={st.hint}>Leave it empty to cover the whole course, or a topic you found hard.</Text>

        <Text style={st.label}>{kind === 'quiz' ? 'QUESTIONS' : 'CARDS'}</Text>
        <View style={st.stepper}>
          <TouchableOpacity
            style={st.stepBtn}
            onPress={() => { hLight(); setCount(c => Math.max(MIN_COUNT, c - 1)); }}
            disabled={creating || count <= MIN_COUNT}
            accessibilityLabel="Fewer"
          >
            <Ionicons name="remove" size={18} color={count <= MIN_COUNT ? C.textSubtle : C.ink} />
          </TouchableOpacity>
          <Text style={st.count}>{count}</Text>
          <TouchableOpacity
            style={st.stepBtn}
            onPress={() => { hLight(); setCount(c => Math.min(MAX_COUNT, c + 1)); }}
            disabled={creating || count >= MAX_COUNT}
            accessibilityLabel="More"
          >
            <Ionicons name="add" size={18} color={count >= MAX_COUNT ? C.textSubtle : C.ink} />
          </TouchableOpacity>
        </View>

        <PrimaryButton
          label={`Make ${what}`}
          icon="sparkles-outline"
          busy={creating}
          onPress={create}
          style={st.sheetBtn}
        />
        {creating && <Text style={st.making}>Making your {what} from your notes… this can take up to 20 seconds.</Text>}
      </BottomSheet>
    </>
  );
}

const st = StyleSheet.create({
  btnRow: { flexDirection: 'row', gap: ui.space.lg },
  half:   { flex: 1 },

  seg: {
    flexDirection: 'row', gap: ui.space.xs, padding: ui.space.xs,
    backgroundColor: C.surfaceSunk, borderRadius: ui.radius.lg, marginBottom: ui.space.l3,
  },
  segBtn:    { flex: 1, height: 38, borderRadius: ui.radius.sm, alignItems: 'center', justifyContent: 'center' },
  segBtnOn:  { backgroundColor: C.inkStrong },
  segText:   { ...ui.type.buttonSm, color: C.ink },
  segTextOn: { color: C.onDark },

  label: { ...ui.type.capsLabel, color: C.textMuted, marginBottom: ui.space.sm, marginTop: ui.space.md },
  input: {
    height: 48, borderRadius: ui.radius.lg, borderWidth: 1, borderColor: C.border,
    paddingHorizontal: ui.space.l3, fontSize: 15, color: C.ink, backgroundColor: C.surfaceSunk,
  },
  hint: { ...ui.type.caption, color: C.textMuted, marginTop: ui.space.sm },

  stepper: { flexDirection: 'row', alignItems: 'center', gap: ui.space.l3 },
  stepBtn: {
    width: 40, height: 40, borderRadius: ui.radius.pill, borderWidth: 1, borderColor: C.border,
    alignItems: 'center', justifyContent: 'center',
  },
  count: { fontSize: 18, fontWeight: '700', color: C.ink, minWidth: 28, textAlign: 'center' },

  sheetBtn: { height: 52, borderRadius: ui.radius.xl, marginTop: ui.space.l5 },
  making:   { ...ui.type.caption, color: C.textMuted, textAlign: 'center', marginTop: ui.space.md },
});
