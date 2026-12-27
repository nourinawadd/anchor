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
  View, Text, StyleSheet, ScrollView, TextInput, Platform, TouchableOpacity,
  KeyboardAvoidingView, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeaderLeft from '../components/HeaderLeft';
import PageSheet, { type PageRef } from '../components/course/PageSheet';
import StudyAnswer from '../components/course/StudyAnswer';
import { NavProps } from '../App';
import { ui, courseColor } from '../constants/theme';
import {
  courseForCategory, createChat, getChat, sendMessage, sendPhotoMessage, rateMessage,
  type ChatMessage, type Citation, type Rating,
} from '../api/study';
import { setCourseTab } from './CourseScreen';
import { hLight, hSelection } from '../utils/haptics';
import { GlassButton } from '../components/Glass';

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
  const categories = nav.user.categories ?? [];
  const courseId = nav.params.courseId;
  const course = categories.find(c => c.id === courseId) ?? null;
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

  // Photo of a question (from the photo library). Whatever is typed in the box
  // goes along as a note ("explain step 2"). The server reads the text, then
  // answers from the notes; the photo itself is never stored.
  const sendPhoto = async () => {
    if (sending || !studyId) return;
    hLight();
    let photo: { uri: string; name: string; mimeType: string } | null = null;
    try {
      const ImagePicker = await import('expo-image-picker');
      // quality < 1 re-encodes to JPEG, so iPhone HEIC photos upload in a supported type.
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      photo = { uri: a.uri, name: (a.fileName ?? 'question.jpg').replace(/\.(heic|heif)$/i, '.jpg'), mimeType: a.mimeType ?? 'image/jpeg' };
    } catch {
      notice("Couldn't open your photos. Please install the latest version of the app.");
      return;
    }
    const note = draft.trim().slice(0, 300);
    setDraft('');
    setSending(true);
    const localId = `u${Date.now()}`;
    setItems(list => [
      ...list.filter(i => i.kind !== 'notice'),
      { id: localId, kind: 'msg', m: { id: localId, role: 'user', content: note ? `${note}\n\n📷 Reading your photo…` : '📷 Reading your photo…', createdAt: new Date().toISOString() } },
    ]);
    try {
      let id = chatId;
      if (!id) {
        const { chat } = await createChat(studyId, nav.token);
        id = chat.id;
        if (alive.current) setChatId(id);
      }
      const { reply, photoText } = await sendPhotoMessage(id, photo, note, nav.token);
      if (!alive.current) return;
      const shown = note ? `${note}\n\n📷 ${photoText}` : `📷 ${photoText}`;
      setItems(list => [
        ...list.map(i => (i.id === localId && i.kind === 'msg' ? { ...i, m: { ...i.m, content: shown } } : i)),
        { id: reply.id, kind: 'msg', m: reply },
      ]);
      if (title === 'New chat') setTitle(photoText.length > 60 ? `${photoText.slice(0, 57).trimEnd()}…` : photoText);
    } catch (e: any) {
      if (e?.status === 401) { nav.signOut(); return; }
      if (!alive.current) return;
      setItems(list => list.filter(i => i.id !== localId));
      if (note) setDraft(note);
      notice(
        e?.code === 'PHOTO_UNREADABLE' ? "Couldn't read any text in that photo. Try a sharper, closer photo."
          : e?.code === 'OCR_UNAVAILABLE' ? 'Reading photos is not available right now.'
          : e?.status === 413 ? 'That photo is too large.'
          : e?.status === 409 ? (e?.message || 'This chat is full. Start a new one.')
          : e?.status === 429 ? 'Slow down — try again in a minute.'
          : e?.status ? (e?.message || "Couldn't answer right now.") : "Couldn't reach the server. Check your connection.",
        e?.status === 409 ? { chatFull: true } : {},
      );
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

  const openCite = (c: Citation) => {
    hLight();
    setViewCite({ materialId: c.materialId, fileName: c.fileName, page: c.page, quote: c.quote });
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

  const renderAssistant = (m: ChatMessage) => {
    return (
      <View style={styles.aiGroup}>
        <View style={styles.aiBubble}>
          <StudyAnswer
            status={m.status ?? 'answered'}
            text={m.content}
            citations={m.citations}
            notice={m.notice}
            onOpenCite={openCite}
            onUpload={goUpload}
          />
        </View>

        {chatId && (
          <View style={styles.rateRow}>
            {(['up', 'down'] as const).map(r => (
              <TouchableOpacity
                key={r}
                style={styles.rateBtn}
                onPress={() => rate(m, r)}
                hitSlop={6}
                accessibilityLabel={r === 'up' ? 'Helpful' : 'Not helpful'}
                accessibilityState={{ selected: m.feedback === r }}
              >
                <Ionicons
                  name={r === 'up'
                    ? (m.feedback === 'up' ? 'thumbs-up' : 'thumbs-up-outline')
                    : (m.feedback === 'down' ? 'thumbs-down' : 'thumbs-down-outline')}
                  size={14}
                  color={m.feedback === r ? C.ink : C.textMuted}
                />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    );
  };

  const renderItem = (it: Item) => {
    if (it.kind === 'notice') {
      return (
        <View key={it.id} style={styles.noticeBubble}>
          <Text style={styles.noticeText}>{it.text}</Text>
          {it.retry && (
            <GlassButton style={styles.smallBtn} onPress={() => send(it.retry!)}>
              <Ionicons name="refresh" size={13} color={C.onDark} />
              <Text style={styles.smallBtnText}>Try again</Text>
            </GlassButton>
          )}
          {it.chatFull && (
            <GlassButton style={styles.smallBtn} onPress={newChat}>
              <Ionicons name="add" size={13} color={C.onDark} />
              <Text style={styles.smallBtnText}>New chat</Text>
            </GlassButton>
          )}
        </View>
      );
    }
    if (it.m.role === 'user') {
      return <View key={it.id} style={styles.userBubble}><Text style={styles.userText}>{it.m.content}</Text></View>;
    }
    return <React.Fragment key={it.id}>{renderAssistant(it.m)}</React.Fragment>;
  };

  const ready = !loading && !loadErr && !!studyId;
  const canSend = ready && draft.trim().length > 0 && !sending;
  const empty = ready && items.length === 0;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <HeaderLeft nav={nav} style={styles.headerBtn} size={24} />
        <View style={[styles.headerTile, { backgroundColor: courseColor(courseId, categories) }]}>
          <Text style={styles.headerTileText}>{name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
          <Text style={styles.headerSub} numberOfLines={1}>{name}</Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.thread}
        contentContainerStyle={styles.threadBody}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {loading && <ActivityIndicator color={C.textMuted} style={styles.spinner} />}
        {loadErr && (
          <TouchableOpacity style={styles.intro} onPress={load}>
            <Text style={styles.introText}>Couldn't open this chat. Tap to try again.</Text>
          </TouchableOpacity>
        )}
        {empty && (
          <View style={styles.intro}>
            <Text style={styles.introText}>
              Ask anything about {name}. Answers come from your uploaded notes, with the page they're on. This chat is saved in the course.
            </Text>
          </View>
        )}
        {items.map(renderItem)}
        {sending && (
          <View style={[styles.aiBubble, styles.typing]}>
            <ActivityIndicator size="small" color={C.textMuted} />
          </View>
        )}
      </ScrollView>

      {empty && (
        <ScrollView
          horizontal
          style={styles.chipsScroll}
          contentContainerStyle={styles.chips}
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {SUGGESTIONS.map(q => (
            <GlassButton key={q} style={styles.chip} onPress={() => send(q)} disabled={sending}>
              <Text style={styles.chipText}>{q}</Text>
            </GlassButton>
          ))}
        </ScrollView>
      )}

      <View style={styles.inputRow}>
        <GlassButton
          style={[styles.photoBtn, (!ready || sending) && styles.sendBtnOff]}
          onPress={sendPhoto}
          disabled={!ready || sending}
          accessibilityLabel="Ask about a photo of a question"
        >
          <Ionicons name="image-outline" size={20} color={C.ink} />
        </GlassButton>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={`Ask about ${name}…`}
          placeholderTextColor={C.textMuted}
          maxLength={MAX_LEN}
          editable={ready}
          returnKeyType="send"
          onSubmitEditing={() => send(draft)}
          accessibilityLabel={`Ask about ${name}`}
        />
        <GlassButton
          style={[styles.sendBtn, !canSend && styles.sendBtnOff]}
          onPress={() => send(draft)}
          disabled={!canSend}
          accessibilityLabel="Send"
        >
          <Ionicons name="paper-plane-outline" size={18} color={C.onDark} />
        </GlassButton>
      </View>

      <PageSheet pageRef={viewCite} token={nav.token} onClose={() => setViewCite(null)} />
    </KeyboardAvoidingView>
  );
}

const C = ui.color;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.surface },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.xs,
    paddingHorizontal: ui.space.xl,
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    height: (Platform.OS === 'ios' ? 50 : 30) + 64,
    borderBottomWidth: 1, borderBottomColor: C.track,
  },
  headerBtn:      { width: ui.hit, height: ui.hit, alignItems: 'center', justifyContent: 'center' },
  headerTile:     { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  headerTileText: { fontSize: 13, fontWeight: '700', color: C.onDark },
  headerText:     { flex: 1, minWidth: 0, paddingLeft: ui.space.sm },
  headerTitle:    { fontSize: 15, fontWeight: '700', color: C.ink },
  headerSub:      { ...ui.type.caption, color: C.textMuted },

  thread:     { flex: 1, backgroundColor: C.surfaceSunk },
  threadBody: { padding: ui.space.l3, gap: ui.space.lg },
  spinner:    { paddingVertical: ui.space.l3 },
  intro: {
    padding: ui.space.xxl, borderRadius: ui.radius.lg,
    borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderStrong,
  },
  introText: { ...ui.type.bodySm, color: C.textMuted, lineHeight: 20 },

  userBubble: {
    alignSelf: 'flex-end', maxWidth: '80%', backgroundColor: C.inkStrong,
    paddingVertical: ui.space.lg, paddingHorizontal: ui.space.xxl,
    borderTopLeftRadius: ui.radius.xxl, borderTopRightRadius: ui.radius.xxl,
    borderBottomLeftRadius: ui.radius.xxl, borderBottomRightRadius: 4,
  },
  userText: { fontSize: 14, lineHeight: 20, color: C.onDark },

  aiGroup:  { gap: ui.space.xs },
  aiBubble: {
    alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: C.surface,
    borderWidth: 1, borderColor: C.track, gap: ui.space.lg,
    paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xxl,
    borderTopLeftRadius: ui.radius.xxl, borderTopRightRadius: ui.radius.xxl,
    borderBottomRightRadius: ui.radius.xxl, borderBottomLeftRadius: 4,
  },
  typing:       { paddingHorizontal: ui.space.l4 },

  rateRow: { flexDirection: 'row', gap: ui.space.xs, paddingLeft: ui.space.sm },
  rateBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },

  noticeBubble: {
    alignSelf: 'flex-start', maxWidth: '88%', gap: ui.space.lg,
    backgroundColor: C.due.bg, borderWidth: 1, borderColor: C.due.border,
    paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xxl, borderRadius: ui.radius.xxl,
  },
  noticeText: { ...ui.type.bodySm, color: C.due.text },
  smallBtn: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: ui.space.sm,
    height: 32, paddingHorizontal: ui.space.xl, borderRadius: ui.radius.pill, backgroundColor: C.inkStrong,
  },
  smallBtnText: { fontSize: 12, fontWeight: '600', color: C.onDark },

  chipsScroll: { flexGrow: 0 },
  chips:       { paddingTop: ui.space.lg, paddingHorizontal: ui.space.l3, gap: ui.space.md },
  chip: {
    height: 34, paddingHorizontal: ui.space.xxl, borderRadius: ui.radius.pill,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '500', color: C.ink },

  inputRow: {
    flexDirection: 'row', gap: ui.space.md,
    paddingTop: ui.space.lg, paddingHorizontal: ui.space.l3, paddingBottom: Platform.OS === 'ios' ? 34 : ui.space.l6,
  },
  input: {
    flex: 1, minWidth: 0, height: 46, borderRadius: ui.radius.pill, borderWidth: 1, borderColor: C.border,
    paddingHorizontal: ui.space.l3, fontSize: 14, color: C.ink, backgroundColor: C.surfaceSunk,
  },
  sendBtn:    { width: 46, height: 46, borderRadius: 23, backgroundColor: C.inkStrong, alignItems: 'center', justifyContent: 'center' },
  sendBtnOff: { opacity: 0.5 },
  photoBtn:   { width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
});
