// frontend/screens/PlanInputScreen.tsx
// Step 1 of 3 of "Plan my study". The user describes their exams, quizzes and
// assignments in their own words; POST /planner/parse turns that into draft
// tasks (nothing is saved), which go to PlanReview. "Add manually instead"
// skips the AI.
import React, { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import BottomBar from '../components/BottomBar';
import { Button, Field, GUTTER, SubHeader, Tag, Txt } from '../ui';
import { useResponsive } from '../utils/responsive';
import { parseStudyText, MAX_PARSE_TEXT, type ParseResult } from '../api/planner';
import { hLight } from '../utils/haptics';

const EXAMPLES = ['exam Thursday', 'chapter 4 is hard', 'about 3 hours'];

/** Params for PlanReview: the draft tasks, the AI's questions, and why it fell back. */
export function reviewParams(result: ParseResult | null): Record<string, string> {
  // reviewMode is always reset: P4's "Edit tasks" sets it, and params carry over.
  if (!result) {
    return { draftTasks: '[]', draftQuestions: '[]', draftNotice: '', draftSource: 'MANUAL', reviewMode: '' };
  }
  const notice = result.tasks.length > 0
    ? ''
    : result.unavailableReason === 'daily_limit'
    ? 'AI limit reached for today — add your tasks below.'
    : "Couldn't read that — add your tasks below.";
  return {
    draftTasks:     JSON.stringify(result.tasks),
    draftQuestions: JSON.stringify(result.questions ?? []),
    draftNotice:    notice,
    draftSource:    result.tasks.length > 0 ? 'AI' : 'MANUAL',
    reviewMode:     '',
  };
}

export default function PlanInputScreen({ nav }: { nav: NavProps }) {
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const [text,  setText]  = useState('');
  const [busy,  setBusy]  = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canContinue = text.trim().length > 0 && !busy;

  const onContinue = async () => {
    if (!canContinue) return;
    hLight();
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      const result = await parseStudyText(text.trim(), nav.token);
      nav.navigate('PlanReview', reviewParams(result));
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      // Keep what they typed; say what happened.
      setError(
        e?.status === 429 ? 'Slow down — try again in a minute.'
        : e?.status ? (e?.message || 'Something went wrong. Please try again.')
        : "Couldn't reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const onManual = () => { hLight(); nav.navigate('PlanReview', reviewParams(null)); };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: 12 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SubHeader small="Step 1 of 3" title="What do you need to study?" onBack={nav.goBack} top={top} />
        <View style={styles.column}>
          <Txt t="body14" tone="muted" style={styles.lead}>
            Write your exams, quizzes and assignments the way you’d say them. Anchor turns them into tasks for you to check.
          </Txt>
          <View style={styles.form}>
            <Field
              label="What’s coming up?"
              tall={150}
              error={!!error}
              value={text}
              onChangeText={t => { setText(t); if (error) setError(null); }}
              maxLength={MAX_PARSE_TEXT}
              placeholder="e.g. Physics exam Thursday, chapters 3–4, chapter 4 is hard."
              editable={!busy}
              accessibilityLabel="Describe what you need to study"
            />
            {error && <Txt t="small13" tone="danger" accessibilityRole="alert">{error}</Txt>}
          </View>
          <View style={styles.likes}>
            <Txt t="small13" tone="muted">You can write things like</Txt>
            <View style={styles.examples}>
              {EXAMPLES.map(e => <Tag key={e} label={e} />)}
            </View>
          </View>
        </View>
      </ScrollView>

      <BottomBar low>
        <Button label="Continue" onPress={onContinue} busy={busy} busyLabel="Reading your tasks…" disabled={!canContinue && !busy} />
        <Pressable
          onPress={onManual}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.manual, { opacity: busy ? 0.45 : pressed ? 0.7 : 1 }]}
        >
          <Txt t="body15">Add manually instead</Txt>
        </Pressable>
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen:   { flex: 1 },
  column:   { paddingTop: 16, paddingHorizontal: GUTTER, gap: 20 },
  lead:     { lineHeight: 20 },
  form:     { gap: 6 },
  likes:    { gap: 8 },
  examples: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  manual:   { height: 44, alignItems: 'center', justifyContent: 'center' },
});
