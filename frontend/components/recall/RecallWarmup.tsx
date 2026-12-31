// The warm-up before a Study session: up to 3 due Recall Cards. The user thinks
// of the answer, shows it, and marks Got it or Forgot (docs/gamification.md §3).
// Skipping has no penalty: cards not answered stay due.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bottle, Button, Card, GUTTER, RoundButton, Txt, Water, useUI } from '../../ui';
import { answerRecallCard } from '../../api/recall';
import { newAnswerId, recallTitle, type DueCards, type RecallResult } from '../../utils/recall';
import { isRetryable } from '../../utils/pendingEnds';
import { hLight, hSelection } from '../../utils/haptics';

const SEA = 176;   // the water at the bottom, behind the buttons

export default function RecallWarmup({ due, token, sidePadding, onBack, onDone }: {
  due: DueCards; token: string | null; sidePadding: number;
  /** Back to New Session. */
  onBack: () => void;
  /** Every card answered, or the warm-up skipped: start the session. */
  onDone: () => void;
}) {
  const c = useUI();
  const { top, bottom } = useSafeAreaInsets();
  const side = GUTTER + sidePadding;
  const [index,    setIndex]    = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy,     setBusy]     = useState(false);
  const [failed,   setFailed]   = useState(false);
  // One id per card, kept across retries, so an answer counts once.
  const answerIds = useRef(due.cards.map(newAnswerId));
  // Leaving while an answer is being sent must not start the session.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const card = due.cards[index];
  const last = index === due.cards.length - 1;

  const answer = async (result: RecallResult) => {
    if (busy) return;
    hLight();
    setBusy(true);
    setFailed(false);
    try {
      await answerRecallCard(card.id, answerIds.current[index], result, token);
    } catch (e) {
      if (!mounted.current) return;
      // Refused (already answered on another device, or gone): move on.
      if (isRetryable(e)) { setBusy(false); setFailed(true); return; }
    }
    if (!mounted.current) return;
    setBusy(false);
    if (last) { onDone(); return; }
    setRevealed(false);
    setIndex(index + 1);
  };

  return (
    <View style={s.root}>
      <View style={[s.bottle, { right: 40 + sidePadding }]}><Bottle size={124} /></View>
      <Water tall={SEA} style={s.sea} />

      <ScrollView
        style={s.scroll}
        contentContainerStyle={[s.body, { paddingTop: top + 9, paddingHorizontal: side }]}
        showsVerticalScrollIndicator={false}
      >
        <RoundButton icon="back" label="Back to New Session" onPress={onBack} />
        <Txt t="title30" accessibilityRole="header" style={s.title}>Warm-up</Txt>
        <Txt t="body14" tone="muted" style={s.from}>{recallTitle(card.sessionDay, due.today)}</Txt>
        <View style={s.progress} accessible accessibilityLabel={`Card ${index + 1} of ${due.cards.length}`}>
          <View style={s.dots}>
            {due.cards.map((d, i) => (
              <View key={d.id} style={[s.dot, { borderColor: c.line, backgroundColor: c.solid }, i === index && { width: 22, backgroundColor: c.ink }]} />
            ))}
          </View>
          <Txt t="small13" tone="muted">{index + 1} of {due.cards.length}</Txt>
        </View>
        <Card style={s.card}>
          <Txt t="sheet22" style={s.front}>{card.front}</Txt>
          {revealed && (
            <View style={[s.answer, { borderTopColor: c.hair }]} accessibilityLiveRegion="polite">
              <Txt t="label13">Your note</Txt>
              <Txt t="body15" style={s.back}>{card.back}</Txt>
            </View>
          )}
        </Card>
      </ScrollView>

      <View style={[s.actions, { left: side, right: side, bottom: Math.max(20, bottom - 8) }]}>
        {failed && <Txt t="small13" tone="danger" center>Couldn’t save your answer. Try again, or skip for now.</Txt>}
        {revealed ? (
          <View style={s.pair}>
            <Button kind="secondary" label="Forgot" onPress={() => answer('FORGOT')} disabled={busy} style={s.half} />
            <Button label="Got it" onPress={() => answer('GOT_IT')} disabled={busy} style={s.half} />
          </View>
        ) : (
          <Button label="Show answer" onPress={() => { hSelection(); setRevealed(true); }} />
        )}
        <Pressable
          style={({ pressed }) => [s.skip, { opacity: busy ? 0.45 : pressed ? 0.7 : 1 }]}
          onPress={() => { hSelection(); onDone(); }}
          disabled={busy}
          accessibilityRole="button"
        >
          <Txt t="body15">Skip and start session</Txt>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root:     { flex: 1 },
  bottle:   { position: 'absolute', bottom: 146 },
  sea:      { position: 'absolute', left: 0, bottom: 0 },
  scroll:   { flex: 1, marginBottom: SEA },
  body:     { paddingBottom: 110 },   // a long card can be scrolled clear of the bottle
  title:    { marginTop: 12 },
  from:     { lineHeight: 20 },
  progress: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 20, paddingBottom: 10 },
  dots:     { flexDirection: 'row', gap: 6 },
  dot:      { width: 8, height: 8, borderWidth: 1, borderRadius: 4 },
  card:     { borderRadius: 24, paddingTop: 20, paddingHorizontal: 18, paddingBottom: 22 },
  front:    { lineHeight: 30 },
  answer:   { marginTop: 18, paddingTop: 14, borderTopWidth: 1 },
  back:     { lineHeight: 22, marginTop: 4 },
  actions:  { position: 'absolute', gap: 10 },
  pair:     { flexDirection: 'row', gap: 12 },
  half:     { flex: 1 },
  skip:     { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
