// frontend/screens/QuizScreen.tsx
// Take a quiz or study a flashcard set made from the course notes
// (docs/study-frontend.md §5).
//
// Quiz: one question at a time → submit → score, each question with the right
// answer, its explanation and its page. Missed questions go to the review
// queue on the server; a memory note may come back too.
// Flashcards: one card at a time, tap to flip.
//
// Params: courseId = the category id (for the header and back), setId.
import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Platform, TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeaderLeft from '../components/HeaderLeft';
import PageSheet, { pageLabel, type PageRef } from '../components/course/PageSheet';
import { NavProps } from '../App';
import { ui, courseColor } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { getSet, submitAttempt, type StudySet, type AttemptResult, type SourceRef } from '../api/study';
import { hLight, hSelection, hSuccess } from '../utils/haptics';
import { GlassButton } from '../components/Glass';

const LETTERS = ['A', 'B', 'C', 'D'];

export default function QuizScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];
  const courseId = nav.params.courseId;
  const setId = nav.params.setId;
  const course = categories.find(c => c.id === courseId) ?? null;

  const [set,      setSet]      = useState<StudySet | null>(null);
  const [loadErr,  setLoadErr]  = useState(false);
  const [index,    setIndex]    = useState(0);
  // Quiz
  const [answers,  setAnswers]  = useState<(number | null)[]>([]);
  const [result,   setResult]   = useState<AttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitErr,  setSubmitErr]  = useState<string | null>(null);
  // Flashcards
  const [flipped,  setFlipped]  = useState(false);
  const [viewPage, setViewPage] = useState<PageRef | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const load = async () => {
    setLoadErr(false);
    try {
      const { set } = await getSet(setId, nav.token);
      if (!alive.current) return;
      setSet(set);
      setAnswers((set.questions ?? []).map(() => null));
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      if (alive.current) setLoadErr(true);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const openPage = (r: SourceRef) => { hLight(); setViewPage({ materialId: r.materialId, fileName: r.fileName, page: r.page }); };

  const questions = set?.questions ?? [];
  const cards = set?.cards ?? [];
  const total = set?.kind === 'quiz' ? questions.length : cards.length;

  const go = (i: number) => {
    hSelection();
    setIndex(i);
    setFlipped(false);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const choose = (i: number) => {
    hSelection();
    setAnswers(a => a.map((v, k) => (k === index ? i : v)));
  };

  const submit = async () => {
    if (submitting || answers.some(a => a === null)) return;
    setSubmitting(true);
    setSubmitErr(null);
    try {
      const r = await submitAttempt(setId, answers as number[], nav.token);
      if (!alive.current) return;
      hSuccess();
      setResult(r);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      if (alive.current) setSubmitErr(e?.status ? (e?.message || "Couldn't score your answers.") : "Couldn't reach the server. Check your connection.");
    } finally {
      if (alive.current) setSubmitting(false);
    }
  };

  const retake = () => {
    hLight();
    setResult(null);
    setAnswers(questions.map(() => null));
    setIndex(0);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const source = (r: SourceRef) => (
    <TouchableOpacity style={styles.source} onPress={() => openPage(r)} accessibilityLabel={`Open ${pageLabel(r)}`} hitSlop={6}>
      <Ionicons name="document-text-outline" size={12} color={C.plan.text} />
      <Text style={styles.sourceText} numberOfLines={1}>From {pageLabel(r)}</Text>
    </TouchableOpacity>
  );

  // ─── Quiz: one question ─────────────────────────────────────────────────────
  const renderQuestion = () => {
    const q = questions[index];
    const chosen = answers[index];
    const last = index === questions.length - 1;
    const allAnswered = answers.every(a => a !== null);
    return (
      <>
        <Text style={styles.progress}>QUESTION {index + 1} OF {questions.length}</Text>
        <View style={styles.bar}><View style={[styles.barFill, { width: `${((index + 1) / questions.length) * 100}%` }]} /></View>
        <Text style={styles.question}>{q.question}</Text>
        {source(q)}
        <View style={styles.options}>
          {q.options.map((o, i) => (
            <TouchableOpacity
              key={i}
              style={[styles.option, chosen === i && styles.optionOn]}
              onPress={() => choose(i)}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityState={{ selected: chosen === i }}
            >
              <View style={[styles.letter, chosen === i && styles.letterOn]}>
                <Text style={[styles.letterText, chosen === i && styles.letterTextOn]}>{LETTERS[i]}</Text>
              </View>
              <Text style={[styles.optionText, chosen === i && styles.optionTextOn]}>{o}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {submitErr && <Text style={styles.error}>{submitErr}</Text>}

        <View style={styles.navRow}>
          <TouchableOpacity
            style={[styles.outlineBtn, index === 0 && styles.btnOff]}
            onPress={() => go(index - 1)}
            disabled={index === 0}
          >
            <Text style={styles.outlineBtnText}>Previous</Text>
          </TouchableOpacity>
          {last ? (
            <GlassButton style={[styles.primaryBtn, (!allAnswered || submitting) && styles.btnOff]} onPress={submit} disabled={!allAnswered || submitting}>
              {submitting ? <ActivityIndicator color={C.onDark} /> : <Text style={styles.primaryBtnText}>Submit</Text>}
            </GlassButton>
          ) : (
            <GlassButton style={[styles.primaryBtn, chosen === null && styles.btnOff]} onPress={() => go(index + 1)} disabled={chosen === null}>
              <Text style={styles.primaryBtnText}>Next</Text>
            </GlassButton>
          )}
        </View>
        {last && !allAnswered && (
          <Text style={styles.hint}>Answer every question to submit ({answers.filter(a => a === null).length} left).</Text>
        )}
      </>
    );
  };

  // ─── Quiz: results ──────────────────────────────────────────────────────────
  const renderResults = (r: AttemptResult) => (
    <>
      <View style={styles.scoreCard}>
        <Text style={styles.scoreLabel}>YOUR SCORE</Text>
        <Text style={styles.score}>{r.correct}/{r.total}</Text>
        <Text style={styles.scoreSub}>
          {r.correct === r.total ? 'All correct — nice work.' : r.correct / r.total >= 0.6 ? 'Good — review the ones you missed.' : 'Worth another look at your notes.'}
        </Text>
      </View>

      {r.review.queued > 0 && (
        <View style={styles.note}>
          <Ionicons name="repeat-outline" size={16} color={C.plan.text} />
          <Text style={styles.noteText}>
            {r.review.queued} missed question{r.review.queued === 1 ? '' : 's'} added to your review.
          </Text>
        </View>
      )}
      {r.memoryUpdated && (
        <View style={styles.note}>
          <Ionicons name="bookmark-outline" size={16} color={C.plan.text} />
          <Text style={styles.noteText}>Noted: {r.memoryUpdated.text}</Text>
        </View>
      )}

      {questions.map((q, i) => {
        const res = r.results[i];
        if (!res) return null;
        return (
          <View key={i} style={styles.resultCard}>
            <View style={styles.resultTop}>
              <Ionicons
                name={res.correct ? 'checkmark-circle' : 'close-circle'}
                size={18}
                color={res.correct ? C.success.text : C.danger.solid}
              />
              <Text style={styles.resultQ}>{i + 1}. {q.question}</Text>
            </View>
            {!res.correct && (
              <Text style={styles.yours}>Your answer: {LETTERS[res.chosen]}. {q.options[res.chosen]}</Text>
            )}
            <Text style={styles.right}>Correct: {LETTERS[res.answerIndex]}. {q.options[res.answerIndex]}</Text>
            {!!res.explanation && <Text style={styles.explain}>{res.explanation}</Text>}
            {source({ materialId: q.materialId, fileName: res.fileName ?? q.fileName, page: res.page ?? q.page })}
          </View>
        );
      })}

      <View style={styles.navRow}>
        <TouchableOpacity style={styles.outlineBtn} onPress={retake}>
          <Text style={styles.outlineBtnText}>Retake</Text>
        </TouchableOpacity>
        <GlassButton style={styles.primaryBtn} onPress={() => { hLight(); nav.goBack(); }}>
          <Text style={styles.primaryBtnText}>Done</Text>
        </GlassButton>
      </View>
    </>
  );

  // ─── Flashcards ─────────────────────────────────────────────────────────────
  const renderCard = () => {
    const c = cards[index];
    const last = index === cards.length - 1;
    return (
      <>
        <Text style={styles.progress}>CARD {index + 1} OF {cards.length}</Text>
        <View style={styles.bar}><View style={[styles.barFill, { width: `${((index + 1) / cards.length) * 100}%` }]} /></View>
        <TouchableOpacity
          style={[styles.flashcard, flipped && styles.flashcardBack]}
          onPress={() => { hSelection(); setFlipped(f => !f); }}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityLabel={flipped ? `Answer: ${c.back}. Tap to show the question.` : `${c.front}. Tap to show the answer.`}
        >
          <Text style={[styles.cardSide, flipped && styles.cardSideBack]}>{flipped ? 'ANSWER' : 'QUESTION'}</Text>
          <Text style={[styles.cardText, flipped && styles.cardTextBack]}>{flipped ? c.back : c.front}</Text>
          <Text style={[styles.cardHint, flipped && styles.cardSideBack]}>Tap to {flipped ? 'see the question' : 'show the answer'}</Text>
        </TouchableOpacity>
        {source(c)}
        <View style={styles.navRow}>
          <TouchableOpacity style={[styles.outlineBtn, index === 0 && styles.btnOff]} onPress={() => go(index - 1)} disabled={index === 0}>
            <Text style={styles.outlineBtnText}>Previous</Text>
          </TouchableOpacity>
          <GlassButton style={styles.primaryBtn} onPress={() => (last ? (hLight(), nav.goBack()) : go(index + 1))}>
            <Text style={styles.primaryBtnText}>{last ? 'Done' : 'Next'}</Text>
          </GlassButton>
        </View>
      </>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <HeaderLeft nav={nav} style={styles.headerBtn} size={24} />
        <View style={[styles.headerTile, { backgroundColor: courseColor(courseId, categories) }]}>
          <Text style={styles.headerTileText}>{(course?.name ?? '?').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle} numberOfLines={1}>{set?.title ?? (set === null && !loadErr ? 'Loading…' : 'Quiz')}</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {course?.name ?? ''}{set?.topic ? ` · ${set.topic}` : ''}
          </Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.body, { paddingHorizontal: ui.space.l3 + sidePadding }]}
        showsVerticalScrollIndicator={false}
      >
        {!set && !loadErr && <ActivityIndicator color={C.textMuted} style={styles.spinner} />}
        {loadErr && (
          <TouchableOpacity style={styles.emptyBox} onPress={load}>
            <Text style={styles.emptyText}>Couldn't open it. Tap to try again.</Text>
          </TouchableOpacity>
        )}
        {set && total === 0 && (
          <View style={styles.emptyBox}><Text style={styles.emptyText}>This set is empty.</Text></View>
        )}
        {set && total > 0 && (
          set.kind === 'quiz'
            ? (result ? renderResults(result) : renderQuestion())
            : renderCard()
        )}
      </ScrollView>

      <PageSheet pageRef={viewPage} token={nav.token} onClose={() => setViewPage(null)} />
    </View>
  );
}

const C = ui.color;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xs,
    paddingHorizontal: ui.space.xl,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    height: (Platform.OS === 'ios' ? 50 : 30) + 64,
  },
  headerBtn:      { width: ui.hit, height: ui.hit, alignItems: 'center', justifyContent: 'center' },
  headerTile:     { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  headerTileText: { fontSize: 13, fontWeight: '700', color: C.onDark },
  headerText:     { flex: 1, minWidth: 0, paddingLeft: ui.space.sm },
  headerTitle:    { fontSize: 15, fontWeight: '700', color: C.ink },
  headerSub:      { ...ui.type.caption, color: C.textMuted },

  body:    { paddingTop: ui.space.l3, paddingBottom: 40, gap: ui.space.xl },
  spinner: { paddingVertical: ui.space.l6 },

  progress: { ...ui.type.capsLabel, color: C.textMuted },
  bar:      { height: 6, borderRadius: 3, backgroundColor: C.track, overflow: 'hidden', marginTop: -ui.space.sm },
  barFill:  { height: 6, borderRadius: 3, backgroundColor: C.inkStrong },

  question: { fontSize: 18, fontWeight: '700', lineHeight: 25, color: C.ink },

  source: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: ui.space.xs, maxWidth: '100%',
    paddingVertical: 4, paddingHorizontal: ui.space.md, borderRadius: ui.radius.pill,
    backgroundColor: C.plan.bg, borderWidth: 1, borderColor: C.plan.border,
  },
  sourceText: { fontSize: 12, fontWeight: '600', color: C.plan.text, flexShrink: 1 },

  options: { gap: ui.space.lg },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xl,
    padding: ui.space.xl, borderRadius: ui.radius.lg,
    borderWidth: 1.5, borderColor: C.border, backgroundColor: C.surface,
  },
  optionOn:     { borderColor: C.inkStrong, backgroundColor: C.surfaceSunk },
  letter: {
    width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: C.border,
    alignItems: 'center', justifyContent: 'center',
  },
  letterOn:     { backgroundColor: C.inkStrong, borderColor: C.inkStrong },
  letterText:   { fontSize: 12, fontWeight: '700', color: C.ink },
  letterTextOn: { color: C.onDark },
  optionText:   { ...ui.type.body, color: C.ink, flex: 1 },
  optionTextOn: { fontWeight: '600' },

  navRow: { flexDirection: 'row', gap: ui.space.lg, marginTop: ui.space.sm },
  primaryBtn: {
    flex: 1, height: 48, borderRadius: ui.radius.lg, backgroundColor: C.inkStrong,
    alignItems: 'center', justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '600', color: C.onDark },
  outlineBtn: {
    flex: 1, height: 48, borderRadius: ui.radius.lg, borderWidth: 1, borderColor: C.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  outlineBtnText: { ...ui.type.buttonSm, color: C.ink },
  btnOff: { opacity: 0.4 },
  hint:   { ...ui.type.caption, color: C.textMuted, textAlign: 'center' },
  error:  { ...ui.type.bodySm, color: C.danger.solid },

  scoreCard: {
    alignItems: 'center', gap: ui.space.xs, paddingVertical: ui.space.l6,
    borderRadius: ui.radius.xl, backgroundColor: C.inkStrong,
  },
  scoreLabel: { ...ui.type.capsLabel, color: C.onDark, opacity: 0.7 },
  score:      { fontSize: 40, fontWeight: '800', color: C.onDark },
  scoreSub:   { ...ui.type.bodySm, color: C.onDark, opacity: 0.85 },

  note: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.md,
    padding: ui.space.xl, borderRadius: ui.radius.lg, backgroundColor: C.plan.bg,
  },
  noteText: { ...ui.type.bodySm, color: C.plan.text, flex: 1 },

  resultCard: {
    gap: ui.space.md, padding: ui.space.xxl, borderRadius: ui.radius.lg,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.track,
  },
  resultTop: { flexDirection: 'row', alignItems: 'flex-start', gap: ui.space.md },
  resultQ:   { ...ui.type.itemTitle, color: C.ink, flex: 1, lineHeight: 20 },
  yours:     { ...ui.type.bodySm, color: C.danger.text },
  right:     { ...ui.type.bodySm, color: C.success.text, fontWeight: '600' },
  explain:   { ...ui.type.bodySm, color: C.textMuted },

  flashcard: {
    minHeight: 240, borderRadius: ui.radius.xl, padding: ui.space.l5, gap: ui.space.l3,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.track,
    alignItems: 'center', justifyContent: 'center',
  },
  flashcardBack: { backgroundColor: C.inkStrong, borderColor: C.inkStrong },
  cardSide:      { ...ui.type.capsLabel, color: C.textMuted },
  cardSideBack:  { color: C.onDark, opacity: 0.7 },
  cardText:      { fontSize: 18, fontWeight: '600', lineHeight: 25, color: C.ink, textAlign: 'center' },
  cardTextBack:  { color: C.onDark },
  cardHint:      { ...ui.type.caption, color: C.textMuted },

  emptyBox: {
    padding: ui.space.xxl, borderRadius: ui.radius.lg,
    borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderStrong,
  },
  emptyText: { ...ui.type.bodySm, color: C.textMuted },
});
