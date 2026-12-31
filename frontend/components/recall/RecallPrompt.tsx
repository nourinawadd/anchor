// On the summary of a completed Study session: "What's one thing you learned?"
// The note becomes a Recall Card; the server's AI suggests a question, which
// the user accepts, edits, or swaps for their note (docs/gamification.md §3).
// Optional: leaving the summary skips it, with no penalty.
import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Bottle, Button, Card, Field, Icon, Txt, fonts } from '../../ui';
import { createRecallCard, chooseRecallFront } from '../../api/recall';
import { RECALL_TEXT_MAX, type RecallCard } from '../../utils/recall';
import { hLight, hSelection, hSuccess } from '../../utils/haptics';

export type RecallStep = 'note' | 'question' | 'edit' | 'saved';

export default function RecallPrompt({ sessionId, token, onStep, style }: {
  sessionId: string; token: string | null;
  /** The step it moved to; it starts at 'note'. */
  onStep?: (step: RecallStep) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [step,  setStep]  = useState<RecallStep>('note');
  const [note,  setNote]  = useState('');
  const [front, setFront] = useState('');
  const [card,  setCard]  = useState<RecallCard | null>(null);
  const [busy,  setBusy]  = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = (next: RecallStep) => { setStep(next); onStep?.(next); };

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e: any) {
      setError(typeof e?.status === 'number' && e.message ? e.message : "Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const finish = () => { hSuccess(); setError(null); go('saved'); };
  const saveNote = () => run(async () => {
    hLight();
    setCard(await createRecallCard(sessionId, note.trim(), token));
    go('question');
  });
  const saveEdit = () => run(async () => {
    setCard(await chooseRecallFront(card!.id, { choice: 'EDIT', front: front.trim() }, token));
    finish();
  });
  const keepNote = () => run(async () => {
    setCard(await chooseRecallFront(card!.id, { choice: 'NOTE' }, token));
    finish();
  });
  const startEdit = () => { hSelection(); setError(null); setFront(card!.front); go('edit'); };

  const failed = !!error && (
    <Txt t="small13" tone="danger" style={s.error} accessibilityLiveRegion="polite">{error}</Txt>
  );
  const small = step === 'note' || step === 'edit';

  return (
    <Card style={style}>
      <View style={s.body}>
        <View style={[s.bottle, small ? { top: 8 } : { top: 10 }]}><Bottle size={small ? 46 : 52} /></View>

        {step === 'note' && (
          <>
            <Txt t="head17" style={s.clear}>What’s one thing you learned?</Txt>
            <Txt t="small13" tone="muted" style={s.sub}>Anchor asks you about it over the next days.</Txt>
            <Input value={note} onChange={setNote} editable={!busy} label="One thing you learned" placeholder="e.g. TCP uses a three-way handshake" />
            {failed}
            <Button label="Save" onPress={saveNote} busy={busy} disabled={!note.trim()} style={s.button} />
            {busy && <Txt t="small13" tone="muted" center style={s.busy}>Writing your question…</Txt>}
          </>
        )}

        {step === 'question' && card && (
          <>
            <Txt t="label13" style={s.clear}>Your recall question</Txt>
            <Txt style={s.question}>{card.front}</Txt>
            <Txt t="small13" tone="muted" style={s.answer}>Answer: {card.back}</Txt>
            {failed}
            <Button label={card.aiQuestion ? 'Use this question' : 'Done'} onPress={finish} disabled={busy} />
            <View style={s.pair}>
              <Button kind="secondary" height={44} label="Edit question" onPress={startEdit} disabled={busy} style={s.half} />
              {card.frontSource === 'AI' && (
                <Button kind="secondary" height={44} label="Keep my note" onPress={keepNote} busy={busy} style={s.half} />
              )}
            </View>
          </>
        )}

        {step === 'edit' && (
          <>
            <Txt t="head17" style={s.clear}>Edit the question</Txt>
            <Input value={front} onChange={setFront} editable={!busy} label="Question" placeholder="Your question" autoFocus />
            {failed}
            <Button label="Save question" onPress={saveEdit} busy={busy} disabled={!front.trim()} style={s.button} />
            <Button
              kind="secondary" height={44} label="Back" disabled={busy} style={s.back}
              onPress={() => { setError(null); go('question'); }}
            />
          </>
        )}

        {step === 'saved' && card && (
          <>
            <View style={s.saved}>
              <Icon name="check" size={16} weight={2.2} />
              <Txt t="label13">Recall card saved</Txt>
            </View>
            <Txt style={s.question}>{card.front}</Txt>
            <Txt t="small13" tone="muted" style={s.when}>It comes back tomorrow, before a Study session.</Txt>
          </>
        )}
      </View>
    </Card>
  );
}

function Input({ value, onChange, editable, label, placeholder, autoFocus }: {
  value: string; onChange: (t: string) => void; editable: boolean; label: string; placeholder: string; autoFocus?: boolean;
}) {
  return (
    <View style={s.field}>
      <Field
        value={value}
        // One line of text: it wraps, but Return closes the keyboard.
        onChangeText={t => onChange(t.replace(/\n/g, ' '))}
        multiline
        submitBehavior="blurAndSubmit"
        returnKeyType="done"
        maxLength={RECALL_TEXT_MAX}
        editable={editable}
        autoFocus={autoFocus}
        placeholder={placeholder}
        accessibilityLabel={label}
        style={s.input}
      />
    </View>
  );
}

const s = StyleSheet.create({
  body:     { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16 },
  bottle:   { position: 'absolute', right: 12 },
  clear:    { paddingRight: 50 },   // clear of the bottle
  sub:      { marginTop: 2, paddingRight: 50 },
  field:    { marginTop: 14 },
  input:    { height: undefined, minHeight: 46, paddingTop: 13, paddingBottom: 13 },   // grows with the note
  button:   { marginTop: 12 },
  busy:     { marginTop: 10 },
  error:    { marginTop: 6, marginBottom: 6 },
  question: { fontFamily: fonts.light, fontSize: 19, lineHeight: 26, marginTop: 6, paddingRight: 50 },
  answer:   { marginTop: 8, marginBottom: 14 },
  pair:     { flexDirection: 'row', gap: 10, marginTop: 10 },
  half:     { flex: 1 },
  back:     { marginTop: 10 },
  saved:    { flexDirection: 'row', alignItems: 'center', gap: 6 },
  when:     { marginTop: 8 },
});
