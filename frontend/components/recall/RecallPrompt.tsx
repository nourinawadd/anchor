// On the summary of a completed Study session: "What's one thing you learned?"
// The note becomes a Recall Card; the server's AI suggests a question, which
// the user accepts, edits, or swaps for their note (docs/gamification.md §3).
// Optional: Skip hides it, with no penalty.
import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Card from '../Card';
import { GlassButton } from '../Glass';
import { ui } from '../../constants/theme';
import { createRecallCard, chooseRecallFront } from '../../api/recall';
import { RECALL_TEXT_MAX, type RecallCard } from '../../utils/recall';
import { hLight, hSelection, hSuccess } from '../../utils/haptics';

type Step = 'note' | 'question' | 'edit' | 'saved' | 'skipped';

export default function RecallPrompt({ sessionId, token, style }: {
  sessionId: string; token: string | null; style?: StyleProp<ViewStyle>;
}) {
  const [step,  setStep]  = useState<Step>('note');
  const [note,  setNote]  = useState('');
  const [front, setFront] = useState('');
  const [card,  setCard]  = useState<RecallCard | null>(null);
  const [busy,  setBusy]  = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (step === 'skipped') return null;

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

  const finish = () => { hSuccess(); setError(null); setStep('saved'); };
  const saveNote = () => run(async () => {
    hLight();
    setCard(await createRecallCard(sessionId, note.trim(), token));
    setStep('question');
  });
  const saveEdit = () => run(async () => {
    setCard(await chooseRecallFront(card!.id, { choice: 'EDIT', front: front.trim() }, token));
    finish();
  });
  const keepNote = () => run(async () => {
    setCard(await chooseRecallFront(card!.id, { choice: 'NOTE' }, token));
    finish();
  });
  const startEdit = () => { hSelection(); setError(null); setFront(card!.front); setStep('edit'); };

  return (
    <Card style={style} padding={ui.space.l5}>
      {step === 'note' && (
        <>
          <Text style={s.title}>What’s one thing you learned?</Text>
          <Text style={s.sub}>Anchor will ask you about it over the next days.</Text>
          <Input value={note} onChange={setNote} editable={!busy} label="One thing you learned" placeholder="e.g. TCP uses a three-way handshake" />
          <Primary
            label={busy ? 'Writing your question…' : 'Save'}
            onPress={saveNote}
            disabled={busy || !note.trim()}
          />
          {!busy && <Link label="Skip" onPress={() => { hSelection(); setStep('skipped'); }} />}
        </>
      )}

      {step === 'question' && card && (
        <>
          <Text style={s.caps}>YOUR RECALL QUESTION</Text>
          <Text style={s.question}>{card.front}</Text>
          <Text style={s.sub}>Answer: {card.back}</Text>
          <Primary label={card.aiQuestion ? 'Use this question' : 'Done'} onPress={finish} disabled={busy} />
          <View style={s.links}>
            <Link label="Edit question" onPress={startEdit} disabled={busy} />
            {card.frontSource === 'AI' && <Link label="Keep my note" onPress={keepNote} disabled={busy} />}
          </View>
        </>
      )}

      {step === 'edit' && (
        <>
          <Text style={s.title}>Edit the question</Text>
          <Input value={front} onChange={setFront} editable={!busy} label="Question" placeholder="Your question" autoFocus />
          <Primary label={busy ? 'Saving…' : 'Save question'} onPress={saveEdit} disabled={busy || !front.trim()} />
          <Link label="Back" onPress={() => { setError(null); setStep('question'); }} disabled={busy} />
        </>
      )}

      {step === 'saved' && card && (
        <>
          <Text style={s.caps}>RECALL CARD SAVED</Text>
          <Text style={s.question}>{card.front}</Text>
          <Text style={s.sub}>It comes back tomorrow, before a Study session.</Text>
        </>
      )}

      {error && <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text>}
    </Card>
  );
}

function Input({ value, onChange, editable, label, placeholder, autoFocus }: {
  value: string; onChange: (t: string) => void; editable: boolean; label: string; placeholder: string; autoFocus?: boolean;
}) {
  return (
    <TextInput
      style={s.input}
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
      placeholderTextColor={ui.color.textMuted}
      accessibilityLabel={label}
    />
  );
}

function Primary({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <GlassButton
      style={[s.primary, disabled && s.disabled]} onPress={onPress} disabled={disabled} activeOpacity={0.8}
      accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}
    >
      <Text style={s.primaryText}>{label}</Text>
    </GlassButton>
  );
}

function Link({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity style={s.link} onPress={onPress} disabled={disabled} accessibilityRole="button">
      <Text style={s.linkText}>{label}</Text>
    </TouchableOpacity>
  );
}

const C = ui.color;
const s = StyleSheet.create({
  title:    { ...ui.type.title, color: C.ink },
  caps:     { ...ui.type.capsLabel, color: C.textMuted, marginBottom: ui.space.sm },
  question: { ...ui.type.title, color: C.ink },
  sub:      { ...ui.type.bodySm, color: C.textMuted, marginTop: ui.space.xs },
  input: {
    ...ui.type.body, color: C.ink, minHeight: 64, textAlignVertical: 'top',
    marginTop: ui.space.xl, padding: ui.space.xl, paddingTop: ui.space.xl,
    backgroundColor: C.surfaceSunk, borderRadius: ui.radius.lg, borderWidth: 1, borderColor: C.border,
  },
  primary: {
    minHeight: ui.hit, alignItems: 'center', justifyContent: 'center', marginTop: ui.space.xl,
    backgroundColor: C.inkStrong, borderRadius: ui.radius.lg, paddingVertical: ui.space.xl,
  },
  primaryText: { ...ui.type.button, color: C.onDark },
  disabled:    { opacity: 0.55 },
  links:       { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', columnGap: ui.space.l6 },
  link:        { minHeight: ui.hit, alignItems: 'center', justifyContent: 'center' },
  linkText:    { ...ui.type.buttonSm, color: C.textMuted },
  error:       { ...ui.type.bodySm, color: C.danger.text, marginTop: ui.space.md, textAlign: 'center' },
});
