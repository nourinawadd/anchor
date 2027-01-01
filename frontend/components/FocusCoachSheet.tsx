// Screen 4 of the "AI Insights + Study" design: the Focus Coach, a tall chat
// sheet that answers questions about the user's own focus data
// (POST /api/ai/coach/conversations…). Answers come in labelled sections —
// measured data vs AI suggestion — which are shown as such.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import AppModal from './AppModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bubble, Chip, Composer, GUTTER, SheetHead, Txt, useSheetFrame, useUI } from '../ui';
import {
  startCoachConversation, sendCoachMessage, rateCoachMessage,
  type CoachMessage, type CoachAssistantMessage,
} from '../api/coach';
import { hLight, hSelection } from '../utils/haptics';
import { useSheetDrag } from './useSheetDrag';
import { ChatNotice, Labelled, RateButtons, useKeyboardUp, Waiting } from './chat';

const SUGGESTIONS = [
  'Why was my focus low this week?',
  'When should I study hard topics?',
  'How long should my sessions be?',
  'How do I keep my streak?',
];

const MAX_LEN = 1000;

/** A local notice shown in the thread (network error, rate limit, full chat). */
type Notice = { id: string; role: 'notice'; text: string; retry?: string };
type ThreadItem = CoachMessage | Notice;

type Props = {
  visible: boolean;
  onClose: () => void;
  token: string | null;
};

export default function FocusCoachSheet({ visible, onClose, token }: Props) {
  const c = useUI();
  const frame = useSheetFrame();
  const { bottom } = useSafeAreaInsets();
  const typing = useKeyboardUp();
  const [convoId, setConvoId] = useState<string | null>(null);
  const [thread,  setThread]  = useState<ThreadItem[]>([]);
  const [draft,   setDraft]   = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  // Swipe down anywhere on the card to close it, as in iOS: on the
  // conversation, once it's scrolled to the top.
  const drag = useSheetDrag(visible, onClose, scrollRef);

  // Keep the newest message in view.
  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [thread, sending]);

  const send = async (raw: string) => {
    const text = raw.trim().slice(0, MAX_LEN);
    if (!text || sending) return;
    hLight();
    setDraft('');
    setSending(true);
    const local: CoachMessage = { id: `u${Date.now()}`, role: 'user', content: text, createdAt: new Date().toISOString() };
    setThread(t => [...t.filter(x => x.role !== 'notice'), local]);
    try {
      let reply: CoachAssistantMessage;
      if (convoId) {
        reply = (await sendCoachMessage(convoId, text, token)).reply;
      } else {
        const res = await startCoachConversation(text, token);
        setConvoId(res.conversation.id);
        reply = res.reply;
      }
      setThread(t => [...t, reply]);
    } catch (e: any) {
      const full = e?.status === 409;
      const notice: Notice = {
        id: `n${Date.now()}`, role: 'notice',
        text: full
          ? (e?.message || 'This conversation is full. Start a new one.')
          : e?.status === 429
          ? 'Slow down — try again in a minute.'
          : e?.status
          ? (e?.message || "The coach couldn't answer right now.")
          : "Couldn't reach the coach. Check your connection.",
        retry: full ? undefined : text,
      };
      // A full conversation starts over on the next message.
      if (full) setConvoId(null);
      setThread(t => [...t, notice]);
    } finally {
      setSending(false);
    }
  };

  const rate = (m: CoachAssistantMessage, rating: 'up' | 'down') => {
    if (!convoId) return;
    hSelection();
    const next = m.feedback === rating ? null : rating;
    setThread(t => t.map(x => (x.id === m.id && x.role === 'assistant' ? { ...x, feedback: next } : x)));
    rateCoachMessage(convoId, m.id, next, token).catch(() => {
      setThread(t => t.map(x => (x.id === m.id && x.role === 'assistant' ? { ...x, feedback: m.feedback } : x)));
    });
  };

  const renderItem = (item: ThreadItem) => {
    if (item.role === 'user') return <Bubble key={item.id} mine>{item.content}</Bubble>;
    if (item.role === 'notice') {
      return (
        <ChatNotice
          key={item.id}
          text={item.text}
          buttons={item.retry ? [{ icon: 'redo', label: 'Try again', onPress: () => send(item.retry!) }] : []}
        />
      );
    }
    const m = item;
    return (
      <View key={m.id}>
        <Bubble>
          {m.status === 'unavailable'
            ? <Labelled>{m.notice ?? "The coach couldn't answer right now. Please try again in a moment."}</Labelled>
            : m.sections.map((s, i) => (
              s.kind === 'measured_data'
                ? <Labelled key={i} label="From your data" color="foam">{s.text}</Labelled>
                : <Labelled key={i} label="Suggestion" color="sea">{s.text}</Labelled>
            ))}
          {m.dataGaps.length > 0 && <Txt t="small13" tone="muted">Not in your data yet: {m.dataGaps.join(', ')}</Txt>}
        </Bubble>
        {m.status === 'ok' && <RateButtons value={m.feedback} onRate={r => rate(m, r)} />}
      </View>
    );
  };

  const canSend = draft.trim().length > 0 && !sending;

  return (
    <AppModal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.wrap}>
        <Animated.View style={[styles.scrim, { backgroundColor: c.scrim, opacity: drag.backdropOpacity }]} pointerEvents="none" />
        <Animated.View style={[styles.dragWrap, { transform: [{ translateY: drag.sheetY }] }]} {...drag.sheetProps}>
        <KeyboardAvoidingView style={[frame, styles.sheet]} {...drag.holdProps} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SheetHead title="Focus Coach" onClose={onClose} closeLabel="Close coach" handle={drag.handleHandlers}>
            <Txt t="small13" tone="muted" style={{ marginTop: -4 }}>Answers use your focus data only</Txt>
          </SheetHead>

          <Animated.ScrollView
            ref={scrollRef}
            style={[styles.thread, { transform: [{ translateY: drag.scrollShift }] }]}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            {...drag.scrollProps}
          >
            <View style={styles.threadBody} {...drag.holdProps}>
              {thread.length === 0 && (
                <Txt t="body14" tone="muted">
                  Hi! Ask me anything about your focus sessions, distractions or your insights. Try one of these:
                </Txt>
              )}
              {thread.map(renderItem)}
              {sending && <Waiting />}
            </View>
          </Animated.ScrollView>

          <ScrollView
            horizontal
            style={styles.chipsScroll}
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.chips} {...drag.holdProps}>
              {SUGGESTIONS.map(q => <Chip key={q} tall label={q} onPress={() => send(q)} disabled={sending} />)}
            </View>
          </ScrollView>

          <View style={[styles.input, { paddingBottom: typing ? 12 : Math.max(20, bottom - 4) }]}>
            <Composer
              value={draft}
              onChangeText={setDraft}
              placeholder="Ask about your focus…"
              accessibilityLabel="Ask about your focus"
              maxLength={MAX_LEN}
              returnKeyType="send"
              onSubmitEditing={() => send(draft)}
              onSend={() => send(draft)}
              canSend={canSend}
            />
          </View>
        </KeyboardAvoidingView>
        </Animated.View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  wrap:     { flex: 1, justifyContent: 'flex-end' },
  scrim:    { ...StyleSheet.absoluteFillObject },
  // The sheet grows with the conversation, up to 96 from the top.
  dragWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet:    { flexShrink: 1, minHeight: '67%', marginTop: 96 },

  thread:     { flexGrow: 1, flexShrink: 1 },
  threadBody: { paddingTop: 16, paddingBottom: 12, paddingHorizontal: GUTTER, gap: 16 },

  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  chips:       { flexDirection: 'row', paddingTop: 4, paddingHorizontal: GUTTER, gap: 8 },
  input:       { paddingTop: 16, paddingHorizontal: GUTTER },
});
