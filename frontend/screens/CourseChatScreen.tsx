// frontend/screens/CourseChatScreen.tsx
// Screen 7 of the "AI Insights + Study" design: a saved chat inside one course.
// Answers come from the course notes (POST /study/chats/:id/messages) with page
// citations; see docs/study-frontend.md §4.
//
// Params: courseId = the category id (as everywhere in the course screens),
// chatId = a saved chat to open, or '' for a new one. A new chat is created on
// the server with the first question.
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import { MessageCard } from '../components/PlanCard';
import PageSheet, { type PageRef } from '../components/course/PageSheet';
import StudyAnswer from '../components/course/StudyAnswer';
import { CourseHeader, LoadError, Loading } from '../components/course/shared';
import { Bubble, Chip, Composer, GUTTER, Icon, Note, SmallButton, Txt, useUI } from '../ui';
import {
  courseForCategory, createChat, getChat, sendMessage, rateMessage,
  type ChatMessage, type Citation, type Rating,
} from '../api/study';
import { setCourseTab } from './CourseScreen';
import { hLight, hSelection } from '../utils/haptics';
import { useResponsive } from '../utils/responsive';

const MAX_LEN = 1000;

type Item =
  | { id: string; kind: 'msg'; m: ChatMessage }
  | { id: string; kind: 'notice'; text: string; retry?: string; chatFull?: boolean };

const SUGGESTIONS = [
  'Summarize the main ideas',
  'Explain the key terms',
  'What should I review first?',
];

export default function CourseChatScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { bottom } = useSafeAreaInsets();
  const side = GUTTER + useResponsive().sidePadding;
  const categories = nav.user.categories ?? [];
  const courseId = nav.params.courseId;
  const course = categories.find(x => x.id === courseId) ?? null;
  const name = course?.name ?? 'this course';

  const [studyId,  setStudyId]  = useState<string | null>(null);
  const [chatId,   setChatId]   = useState<string | null>(nav.params.chatId || null);
  const [title,    setTitle]    = useState('New chat');
  const [items,    setItems]    = useState<Item[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [loadErr,  setLoadErr]  = useState(false);
  const [draft,    setDraft]    = useState('');
  const [sending,  setSending]  = useState(false);
  // Page viewer (tapping a citation).
  const [viewCite, setViewCite] = useState<PageRef | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  // Over the keyboard the input needs no room for the home indicator or the session pill.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false)),
    ];
    return () => subs.forEach(x => x.remove());
  }, []);

  // The study course (once per open) and, for a saved chat, its messages.
  const load = async () => {
    setLoading(true);
    setLoadErr(false);
    try {
      const { course: sc } = await courseForCategory(courseId, nav.token);
      if (!alive.current) return;
      setStudyId(sc.id);
      if (chatId) {
        const { chat } = await getChat(chatId, nav.token);
        if (!alive.current) return;
        setTitle(chat.title);
        setItems(chat.messages.map(m => ({ id: m.id, kind: 'msg', m })));
      }
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      if (e?.status === 404 && chatId) { setChatId(null); }   // deleted meanwhile → start fresh
      else if (alive.current) setLoadErr(true);
    } finally {
      if (alive.current) setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [items, sending]);

  const notice = (text: string, extra: Partial<Extract<Item, { kind: 'notice' }>> = {}) =>
    setItems(list => [...list, { id: `n${Date.now()}`, kind: 'notice', text, ...extra }]);

  const send = async (raw: string) => {
    const text = raw.trim().slice(0, MAX_LEN);
    if (!text || sending || !studyId) return;
    hLight();
    setDraft('');
    setSending(true);
    const localId = `u${Date.now()}`;
    setItems(list => [
      ...list.filter(i => i.kind !== 'notice'),
      { id: localId, kind: 'msg', m: { id: localId, role: 'user', content: text, createdAt: new Date().toISOString() } },
    ]);
    try {
      let id = chatId;
      if (!id) {
        const { chat } = await createChat(studyId, nav.token);
        id = chat.id;
        if (alive.current) setChatId(id);
      }
      const { reply } = await sendMessage(id, text, nav.token);
      if (!alive.current) return;
      setItems(list => [...list, { id: reply.id, kind: 'msg', m: reply }]);
      if (title === 'New chat') setTitle(text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      if (!alive.current) return;
      // The question wasn't saved: take it back out and offer to retry.
      setItems(list => list.filter(i => i.id !== localId));
      if (e?.status === 409) notice(e?.message || 'This chat is full. Start a new one.', { chatFull: true });
      else if (e?.status === 429) notice('Slow down — try again in a minute.', { retry: text });
      else notice(e?.status ? (e?.message || "Couldn't answer right now.") : "Couldn't reach the server. Check your connection.", { retry: text });
    } finally {
      if (alive.current) setSending(false);
    }
  };

  const rate = async (m: ChatMessage, r: 'up' | 'down') => {
    if (!chatId) return;
    hSelection();
    const next: Rating = m.feedback === r ? null : r;
    const set = (f: Rating) => setItems(list => list.map(i => (i.kind === 'msg' && i.m.id === m.id ? { ...i, m: { ...i.m, feedback: f } } : i)));
    set(next);
    try { await rateMessage(chatId, m.id, next, nav.token); }
    catch { if (alive.current) set(m.feedback ?? null); }
  };

  const openCite = (cite: Citation) => {
    hLight();
    setViewCite({ materialId: cite.materialId, fileName: cite.fileName, page: cite.page, quote: cite.quote });
  };

  const goUpload = () => {
    hLight();
    setCourseTab(courseId, 'materials');
    nav.backTo('Course', { courseId });
  };

  const newChat = () => {
    hLight();
    setChatId(null);
    setTitle('New chat');
    setItems([]);
  };

  const renderAnswer = (m: ChatMessage) => (
    <View key={m.id}>
      <Bubble>
        <StudyAnswer
          status={m.status ?? 'answered'}
          text={m.content}
          citations={m.citations}
          onOpenCite={openCite}
          onUpload={goUpload}
        />
      </Bubble>

      {chatId && (
        <View style={styles.rate}>
          {(['up', 'down'] as const).map(r => {
            const on = m.feedback === r;
            return (
              <Pressable
                key={r}
                style={({ pressed }) => [styles.rateTarget, pressed && { opacity: 0.7 }]}
                onPress={() => rate(m, r)}
                accessibilityRole="button"
                accessibilityLabel={r === 'up' ? 'Helpful' : 'Not helpful'}
                accessibilityState={{ selected: on }}
              >
                <View style={[styles.rateCircle, on && { backgroundColor: c.water }]}>
                  <Icon name={r === 'up' ? 'thumbUp' : 'thumbDown'} size={16} color={on ? c.ink : c.muted} />
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );

  const renderItem = (it: Item) => {
    if (it.kind === 'notice') {
      return (
        <Note key={it.id} icon="alert" tone="coral">
          <View style={styles.notice}>
            <Txt t="body14">{it.text}</Txt>
            {it.retry && <SmallButton icon="redo" label="Try again" onPress={() => send(it.retry!)} />}
            {it.chatFull && <SmallButton icon="plus" label="New chat" onPress={newChat} />}
          </View>
        </Note>
      );
    }
    return it.m.role === 'user' ? <Bubble key={it.id} mine>{it.m.content}</Bubble> : renderAnswer(it.m);
  };

  const ready = !loading && !loadErr && !!studyId;
  const canSend = ready && draft.trim().length > 0 && !sending;
  const empty = ready && items.length === 0;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <CourseHeader nav={nav} courseId={courseId} title={title} small={name} />

      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={[styles.thread, { paddingHorizontal: side }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {loading && <Loading />}
        {loadErr && <LoadError text="Couldn't open this chat." onRetry={load} />}
        {empty && (
          <MessageCard>
            {`Ask anything about ${name}. Answers come from your uploaded notes, with the page they're on. This chat is saved in the course.`}
          </MessageCard>
        )}
        {items.map(renderItem)}
        {sending && (
          <View style={styles.waiting} accessible accessibilityLabel="Waiting for the answer">
            <Bubble><ActivityIndicator size="small" color={c.muted} /></Bubble>
          </View>
        )}
      </ScrollView>

      {empty && (
        <View style={[styles.chips, { paddingHorizontal: side }]}>
          {SUGGESTIONS.map(q => <Chip key={q} label={q} onPress={() => send(q)} />)}
        </View>
      )}

      <View style={{ paddingTop: 12, paddingHorizontal: side, paddingBottom: typing ? 12 : nav.hasLiveSession ? bottom + 68 : Math.max(20, bottom - 4) }}>
        <Composer
          value={draft}
          onChangeText={setDraft}
          placeholder={`Ask about ${name}…`}
          accessibilityLabel={`Ask about ${name}`}
          maxLength={MAX_LEN}
          editable={ready}
          returnKeyType="send"
          onSubmitEditing={() => send(draft)}
          onSend={() => send(draft)}
          canSend={canSend}
        />
      </View>

      <PageSheet pageRef={viewCite} token={nav.token} onClose={() => setViewCite(null)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  thread: { paddingTop: 20, paddingBottom: 12, gap: 14 },
  notice: { gap: 10, alignItems: 'flex-start' },
  waiting: { alignSelf: 'flex-start' },

  // The 44 pt targets reach into the space around them.
  rate:       { flexDirection: 'row', marginTop: -2, marginBottom: -10, marginLeft: -4 },
  rateTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  rateCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },

  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 10, paddingTop: 12 },
});
