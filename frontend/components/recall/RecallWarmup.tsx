// The warm-up before a Study session: up to 3 due Recall Cards. The user thinks
// of the answer, shows it, and marks Got it or Forgot (docs/gamification.md §3).
// Skipping has no penalty: cards not answered stay due.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import Card from '../Card';
import { GlassButton } from '../Glass';
import { ui } from '../../constants/theme';
import { answerRecallCard } from '../../api/recall';
import { newAnswerId, recallTitle, type DueCards, type RecallResult } from '../../utils/recall';
import { isRetryable } from '../../utils/pendingEnds';
import { hLight, hSelection } from '../../utils/haptics';

export default function RecallWarmup({ due, token, sidePadding, onDone }: {
  due: DueCards; token: string | null; sidePadding: number;
  /** Every card answered, or the warm-up skipped: start the session. */
  onDone: () => void;
}) {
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
      <ScrollView contentContainerStyle={[s.body, { paddingHorizontal: ui.space.l5 + sidePadding }]} showsVerticalScrollIndicator={false}>
        <View style={s.head}>
          <Text style={s.title}>{recallTitle(card.sessionDay, due.today)}</Text>
          <Text style={s.count} accessibilityLabel={`Card ${index + 1} of ${due.cards.length}`}>
            {index + 1} of {due.cards.length}
          </Text>
        </View>
        <Card padding={ui.space.l6}>
          <Text style={s.front}>{card.front}</Text>
          {revealed && (
            <View style={s.answer} accessibilityLiveRegion="polite">
              <Text style={s.caps}>YOUR NOTE</Text>
              <Text style={s.back}>{card.back}</Text>
            </View>
          )}
        </Card>
        {failed && <Text style={s.error}>Couldn’t save your answer. Try again, or skip for now.</Text>}
      </ScrollView>

      <View style={[s.actions, { paddingHorizontal: ui.space.l5 + sidePadding }]}>
        {revealed ? (
          <View style={s.row}>
            <GlassButton style={[s.btn, s.forgot, busy && s.disabled]} onPress={() => answer('FORGOT')} disabled={busy} accessibilityRole="button">
              <Text style={s.forgotText}>Forgot</Text>
            </GlassButton>
            <GlassButton style={[s.btn, s.dark, busy && s.disabled]} onPress={() => answer('GOT_IT')} disabled={busy} accessibilityRole="button">
              <Text style={s.darkText}>Got it</Text>
            </GlassButton>
          </View>
        ) : (
          <View style={s.row}>
            <GlassButton style={[s.btn, s.dark]} onPress={() => { hSelection(); setRevealed(true); }} accessibilityRole="button">
              <Text style={s.darkText}>Show answer</Text>
            </GlassButton>
          </View>
        )}
        <TouchableOpacity style={s.skip} onPress={() => { hSelection(); onDone(); }} disabled={busy} accessibilityRole="button">
          <Text style={s.skipText}>Skip and start session</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const C = ui.color;
const s = StyleSheet.create({
  root:    { flex: 1 },
  body:    { paddingTop: ui.space.l5, paddingBottom: ui.space.l5, gap: ui.space.xl },
  head:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: ui.space.xl },
  title:   { ...ui.type.title, color: C.ink, flexShrink: 1 },
  count:   { ...ui.type.bodySm, color: C.textMuted },
  front:   { fontSize: 20, fontWeight: '600', lineHeight: 28, color: C.ink },
  answer:  { marginTop: ui.space.l5, paddingTop: ui.space.l5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.borderStrong },
  caps:    { ...ui.type.capsLabel, color: C.textMuted, marginBottom: ui.space.sm },
  back:    { ...ui.type.lead, color: C.ink },
  error:   { ...ui.type.bodySm, color: C.danger.text, textAlign: 'center' },
  actions: { paddingTop: ui.space.xl, paddingBottom: 30 },
  row:     { flexDirection: 'row', gap: ui.space.xl },
  btn:     { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: ui.radius.xl },
  dark:    { backgroundColor: C.inkStrong },
  darkText: { ...ui.type.button, color: C.onDark },
  forgot:   { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong },
  forgotText: { ...ui.type.button, color: C.ink },
  disabled: { opacity: 0.55 },
  skip:     { minHeight: ui.hit, alignItems: 'center', justifyContent: 'center', marginTop: ui.space.sm },
  skipText: { ...ui.type.buttonSm, color: C.textMuted },
});
