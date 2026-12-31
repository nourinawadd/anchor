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
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { NavProps } from '../App';
import BottomBar from '../components/BottomBar';
import { MessageCard } from '../components/PlanCard';
import PageSheet, { pageLabel, type PageRef } from '../components/course/PageSheet';
import { CourseHeader, LoadError, Loading } from '../components/course/shared';
import {
  Button, Card, GUTTER, Icon, Note, OctoHappy, OctoThinking, PageChip, ProgressBar, Section, Stars, Txt, Water,
  lift, radius, useUI, type Star,
} from '../ui';
import { useResponsive } from '../utils/responsive';
import { getSet, submitAttempt, type StudySet, type AttemptResult, type SourceRef } from '../api/study';
import { hLight, hSelection, hSuccess } from '../utils/haptics';

const LETTERS = ['A', 'B', 'C', 'D'];
const WATER = 58;
// Night only, in the score card. From design/layout/QuizResult.txt.
const STARS: Star[] = [[187, 37, 3], [156, 74, 3], [192, 61, 1], [141, 18, 1], [176, 12, 2], [173, 50, 1]];

const scoreWords = (correct: number, total: number) =>
  correct === total ? 'All correct — nice work.'
  : correct / total < 0.6 ? 'Worth another look at your notes.'
  : total - correct === 1 ? 'Review the one you missed.' : 'Review the ones you missed.';

export default function QuizScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { sidePadding } = useResponsive();
  const courseId = nav.params.courseId;
  const setId = nav.params.setId;
  const course = nav.user.categories?.find(x => x.id === courseId) ?? null;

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
    <PageChip label={pageLabel(r)} onPress={() => openPage(r)} accessibilityLabel={`Open ${pageLabel(r)}`} />
  );

  const progress = (what: string) => {
    const label = `${what} ${index + 1} of ${total}`;
    return (
      <View style={styles.progress}>
        <Txt t="small13" tone="muted">{label}</Txt>
        <ProgressBar height={12} value={(index + 1) / total} label={label} />
      </View>
    );
  };

  // ─── Quiz: one question ─────────────────────────────────────────────────────
  const renderQuestion = () => {
    const q = questions[index];
    return (
      <View style={styles.column}>
        {progress('Question')}
        <Txt t="head21" style={styles.question}>{q.question}</Txt>
        <View style={styles.source}>{source(q)}</View>
        <View style={styles.options}>
          {q.options.map((o, i) => {
            const on = answers[index] === i;
            return (
              <Pressable
                key={i}
                style={({ pressed }) => [styles.option, { borderColor: c.line, backgroundColor: on ? c.water : c.glass }, pressed && { opacity: 0.8 }]}
                onPress={() => choose(i)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <View style={[styles.letter, { borderColor: c.line, backgroundColor: on ? c.dark : c.solid }]}>
                  <Txt t="small13" tone={on ? 'onDark' : 'ink'}>{LETTERS[i]}</Txt>
                </View>
                <Txt style={styles.grow}>{o}</Txt>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  const questionBar = () => {
    const last = index === questions.length - 1;
    const left = answers.filter(a => a === null).length;
    return (
      <>
        {submitErr && <Txt t="small13" tone="danger" center>{submitErr}</Txt>}
        {last && left > 0 && <Txt t="tiny12" tone="muted" center>Answer every question to submit ({left} left).</Txt>}
        <View style={styles.pair}>
          <Button kind="secondary" label="Previous" onPress={() => go(index - 1)} disabled={index === 0 || submitting} style={styles.half} />
          {last
            ? <Button label="Submit" onPress={submit} busy={submitting} disabled={left > 0} style={styles.half} />
            : <Button label="Next" onPress={() => go(index + 1)} disabled={answers[index] === null} style={styles.half} />}
        </View>
      </>
    );
  };

  // ─── Quiz: results ──────────────────────────────────────────────────────────
  const renderResults = (r: AttemptResult) => {
    const Octo = r.correct / r.total >= 0.6 ? OctoHappy : OctoThinking;
    // The missed ones first, as on the board.
    const order = questions.map((_, i) => i).filter(i => r.results[i])
      .sort((a, b) => Number(r.results[a].correct) - Number(r.results[b].correct) || a - b);
    return (
      <View style={styles.results}>
        <Card>
          <Stars at={STARS} />
          <View style={styles.score}>
            <Water tall={WATER} style={styles.water} />
            <View style={styles.octo}><Octo size={108} /></View>
            <View style={styles.scoreText}>
              <Txt t="label13">Your score</Txt>
              <Txt t="number40">{r.correct} of {r.total}</Txt>
              <Txt t="small13" style={styles.scoreWords}>{scoreWords(r.correct, r.total)}</Txt>
            </View>
          </View>
        </Card>

        {r.review.queued > 0 && (
          <Note icon="redo">{`${r.review.queued} missed question${r.review.queued === 1 ? '' : 's'} added to your review.`}</Note>
        )}
        {r.memoryUpdated && <Note icon="bulb">{`Noted: ${r.memoryUpdated.text}`}</Note>}

        <Section title="Your answers">
          <Card>
            {order.map((i, n) => {
              const q = questions[i], res = r.results[i];
              return (
                <View key={i} style={[styles.answer, n > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}>
                  <View
                    style={[styles.mark, { borderColor: c.line, backgroundColor: res.correct ? c.water : c.coral }]}
                    accessible
                    accessibilityLabel={res.correct ? 'Right' : 'Wrong'}
                  >
                    <Icon name={res.correct ? 'check' : 'x'} size={13} weight={2.2} color={res.correct ? c.ink : c.onCoral} />
                  </View>
                  <View style={styles.grow}>
                    <Txt>{i + 1}. {q.question}</Txt>
                    {!res.correct && <Txt t="small13" tone="muted">Your answer: {LETTERS[res.chosen]}. {q.options[res.chosen]}</Txt>}
                    <Txt t="label13">Correct: {LETTERS[res.answerIndex]}. {q.options[res.answerIndex]}</Txt>
                    {!!res.explanation && <Txt t="small13" tone="muted">{res.explanation}</Txt>}
                    {source({ materialId: q.materialId, fileName: res.fileName ?? q.fileName, page: res.page ?? q.page })}
                  </View>
                </View>
              );
            })}
          </Card>
        </Section>
      </View>
    );
  };

  const resultsBar = () => (
    <View style={styles.pair}>
      <Button kind="secondary" label="Retake" onPress={retake} style={styles.half} />
      <Button label="Done" onPress={() => { hLight(); nav.goBack(); }} style={styles.half} />
    </View>
  );

  // ─── Flashcards ─────────────────────────────────────────────────────────────
  const renderCard = () => {
    const card = cards[index];
    return (
      <View style={styles.column}>
        {progress('Card')}
        <Pressable
          style={({ pressed }) => [styles.flashcard, { borderColor: c.line, backgroundColor: c.glass, boxShadow: lift(c) }, pressed && { opacity: 0.8 }]}
          onPress={() => { hSelection(); setFlipped(f => !f); }}
          accessibilityRole="button"
          accessibilityLabel={flipped ? `Answer: ${card.back}. Tap to show the question.` : `${card.front}. Tap to show the answer.`}
        >
          <Txt t="label13">{flipped ? 'Answer' : 'Question'}</Txt>
          <Txt t="number24" center style={styles.cardText}>{flipped ? card.back : card.front}</Txt>
          <Txt t="small13" tone="muted">Tap to {flipped ? 'see the question' : 'show the answer'}</Txt>
        </Pressable>
        <View style={styles.source}>{source(card)}</View>
      </View>
    );
  };

  const cardBar = () => {
    const last = index === cards.length - 1;
    return (
      <View style={styles.pair}>
        <Button kind="secondary" label="Previous" onPress={() => go(index - 1)} disabled={index === 0} style={styles.half} />
        <Button label={last ? 'Done' : 'Next'} onPress={() => (last ? (hLight(), nav.goBack()) : go(index + 1))} style={styles.half} />
      </View>
    );
  };

  const isQuiz = set?.kind === 'quiz';

  return (
    <View style={styles.screen}>
      <CourseHeader
        nav={nav}
        courseId={courseId}
        title={set?.title ?? (loadErr ? 'Quiz' : 'Loading…')}
        small={[course?.name, set?.topic].filter(Boolean).join(', ')}
      />

      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={{ paddingTop: result ? 16 : 20, paddingBottom: 12, paddingHorizontal: GUTTER + sidePadding }}
        showsVerticalScrollIndicator={false}
      >
        {!set && !loadErr && <Loading />}
        {loadErr && <LoadError text="Couldn't open it." onRetry={load} />}
        {set && total === 0 && <MessageCard>This set is empty.</MessageCard>}
        {total > 0 && (!isQuiz ? renderCard() : result ? renderResults(result) : renderQuestion())}
      </ScrollView>

      {total > 0 && (
        <BottomBar pill={nav.hasLiveSession}>
          {!isQuiz ? cardBar() : result ? resultsBar() : questionBar()}
        </BottomBar>
      )}

      <PageSheet pageRef={viewPage} token={nav.token} onClose={() => setViewPage(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  grow:   { flex: 1, minWidth: 0 },
  column: { gap: 18 },
  pair:   { flexDirection: 'row', gap: 12 },
  half:   { flex: 1 },

  progress: { gap: 8 },
  question: { lineHeight: 28 },
  // The chip's 44 pt target reaches into the space around it.
  source:   { marginVertical: -4 },

  options: { gap: 10 },
  option:  {
    minHeight: 56, borderWidth: 1, borderRadius: radius.button, paddingVertical: 8, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  letter: { width: 30, height: 30, borderWidth: 1, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },

  results:    { gap: 14 },
  score:      { minHeight: 142 },
  water:      { position: 'absolute', left: 0, bottom: 0 },
  octo:       { position: 'absolute', right: 18, top: 8 },
  scoreText:  { paddingVertical: 14, paddingHorizontal: 16 },
  scoreWords: { marginTop: 34 },
  answer:     { flexDirection: 'row', gap: 10, paddingTop: 13, paddingHorizontal: 16, paddingBottom: 8 },
  mark:       { width: 22, height: 22, borderWidth: 1, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },

  flashcard: {
    minHeight: 336, padding: 20, borderWidth: 1, borderRadius: radius.dialog,
    alignItems: 'center', justifyContent: 'space-between', gap: 16,
  },
  cardText: { fontSize: 23, lineHeight: 31 },
});
