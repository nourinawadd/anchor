// frontend/screens/MemoryScreen.tsx
// "My memory", pushed from Settings: what the AI study features remember about
// how the student studies (docs/study-frontend.md §7). Off by default.
//
// The switch is consent: turning it off stops memory being used or added to,
// but keeps the items (the student deletes them here). Inferred items come
// from quiz scores and sessions — never chats — and expire after 180 days;
// items the student adds or edits are theirs and never expire.
import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Platform, TouchableOpacity, TextInput,
  ActivityIndicator, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeaderLeft from '../components/HeaderLeft';
import BottomSheet from '../components/BottomSheet';
import {
  SettingsSection, SettingsRow, SwitchRow, ChipRow, SheetFieldLabel,
} from '../components/SettingsList';
import { NavProps } from '../App';
import { ui } from '../constants/theme';
import { useResponsive } from '../utils/responsive';
import { hLight, hSuccess } from '../utils/haptics';
import { GlassButton } from '../components/Glass';
import {
  getMemory, setMemoryEnabled, addMemory, editMemory, deleteMemory, deleteAllMemory,
  type MemoryItem, type MemoryKind,
} from '../api/study';

const C = ui.color;
const MAX_TEXT = 160, MAX_TOPIC = 80;

const GROUPS: { kind: MemoryKind; label: string; add: string; placeholder: string }[] = [
  { kind: 'weak_topic',     label: 'FINDS HARD',  add: 'Finds hard',  placeholder: 'e.g. I mix up left and right joins' },
  { kind: 'mastered_topic', label: 'KNOWS WELL',  add: 'Knows well',  placeholder: 'e.g. I know normalization well' },
  { kind: 'preference',     label: 'PREFERENCES', add: 'Preference',  placeholder: 'e.g. I like short examples first' },
  { kind: 'goal',           label: 'GOALS',       add: 'Goal',        placeholder: 'e.g. Get an A in Databases' },
];
const needsTopic = (k: MemoryKind) => k === 'weak_topic' || k === 'mastered_topic';
const kindLabel = (k: MemoryKind) => GROUPS.find(g => g.kind === k)!.add;

type Sheet =
  | { mode: 'add' }
  | { mode: 'edit'; item: MemoryItem };

export default function MemoryScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const [enabled,  setEnabled]  = useState<boolean | null>(null);
  const [items,    setItems]    = useState<MemoryItem[]>([]);
  const [loadErr,  setLoadErr]  = useState(false);
  const [sheet,    setSheet]    = useState<Sheet | null>(null);
  const [kind,     setKind]     = useState<MemoryKind>('weak_topic');
  const [text,     setText]     = useState('');
  const [topic,    setTopic]    = useState('');
  const [busy,     setBusy]     = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const authOr = (e: any, fallback: () => void) => {
    if (e?.status === 401) { nav.signOut(); return; }
    fallback();
  };

  const load = async () => {
    setLoadErr(false);
    try {
      const r = await getMemory(nav.token);
      if (!alive.current) return;
      setEnabled(r.enabled);
      setItems(r.items);
    } catch (e: any) {
      authOr(e, () => { if (alive.current) setLoadErr(true); });
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const toggle = async (v: boolean) => {
    const prev = enabled;
    setEnabled(v);
    try {
      await setMemoryEnabled(v, nav.token);
      // Turning it on can add session preferences straight away.
      if (v) load();
    } catch (e: any) {
      authOr(e, () => {
        if (!alive.current) return;
        setEnabled(prev);
        Alert.alert("Couldn't change this setting", e?.message || 'Please try again.');
      });
    }
  };

  const openAdd = () => {
    hLight();
    setKind('weak_topic'); setText(''); setTopic('');
    setSheet({ mode: 'add' });
  };

  const openEdit = (item: MemoryItem) => {
    hLight();
    setKind(item.kind); setText(item.text); setTopic(item.topic ?? '');
    setSheet({ mode: 'edit', item });
  };

  const t = text.trim(), tp = topic.trim();
  const canSave = !!t && (!needsTopic(kind) || !!tp) && !busy;

  const save = async () => {
    if (!canSave || !sheet) return;
    setBusy(true);
    try {
      if (sheet.mode === 'add') {
        const { item } = await addMemory({ kind, text: t, ...(needsTopic(kind) ? { topic: tp } : {}) }, nav.token);
        if (!alive.current) return;
        setItems(list => [item, ...list]);
      } else {
        const patch: { text?: string; topic?: string | null } = { text: t };
        if (needsTopic(kind)) patch.topic = tp;
        const { item } = await editMemory(sheet.item.id, patch, nav.token);
        if (!alive.current) return;
        setItems(list => list.map(i => (i.id === item.id ? item : i)));
      }
      hSuccess();
      setSheet(null);
    } catch (e: any) {
      authOr(e, () => Alert.alert("Couldn't save it", e?.message || 'Please try again.'));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const removeOne = (item: MemoryItem) => {
    Alert.alert('Forget this?', item.text, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Forget', style: 'destructive', onPress: async () => {
          try {
            await deleteMemory(item.id, nav.token);
            if (!alive.current) return;
            setItems(list => list.filter(i => i.id !== item.id));
            setSheet(null);
          } catch (e: any) {
            authOr(e, () => Alert.alert("Couldn't delete it", e?.message || 'Please try again.'));
          }
        },
      },
    ]);
  };

  const removeAll = () => {
    Alert.alert('Forget everything?', 'Every item in your memory will be deleted. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete all', style: 'destructive', onPress: async () => {
          try {
            await deleteAllMemory(nav.token);
            if (alive.current) setItems([]);
          } catch (e: any) {
            authOr(e, () => Alert.alert("Couldn't delete your memory", e?.message || 'Please try again.'));
          }
        },
      },
    ]);
  };

  const itemRow = (item: MemoryItem) => (
    <TouchableOpacity
      key={item.id}
      style={s.item}
      onPress={() => openEdit(item)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${item.text}. Edit`}
    >
      <View style={s.itemText}>
        <Text style={s.itemTitle}>{item.text}</Text>
        {item.topic && !item.text.toLowerCase().includes(item.topic.toLowerCase()) && (
          <Text style={s.itemMeta}>Topic: {item.topic}</Text>
        )}
        <Text style={s.itemMeta}>
          {item.source === 'inferred'
            ? (item.evidence ? `Based on: ${item.evidence}` : 'Noticed from your quizzes and sessions')
            : 'Added by you'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
    </TouchableOpacity>
  );

  const group = GROUPS.find(g => g.kind === kind)!;

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={[s.container, { paddingHorizontal: ui.space.l3 + sidePadding }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.header}>
          <HeaderLeft nav={nav} style={s.headerBtn} size={24} />
          <Text style={s.title}>My memory</Text>
        </View>

        {enabled === null && !loadErr && <ActivityIndicator color={C.textMuted} style={s.spinner} />}
        {loadErr && (
          <TouchableOpacity style={s.emptyBox} onPress={load}>
            <Text style={s.emptyText}>Couldn't load your memory. Tap to try again.</Text>
          </TouchableOpacity>
        )}

        {enabled !== null && (<>
          <SettingsSection footnote="Let Anchor remember topics you find hard and how you like to study, to personalize answers, quizzes and plans. Only from quiz scores and sessions, never from your chats.">
            <SwitchRow label="Remember how I study" value={enabled} onChange={toggle} />
          </SettingsSection>

          {!enabled && items.length > 0 && (
            <View style={s.note}>
              <Ionicons name="pause-circle-outline" size={16} color={C.neutral.text} />
              <Text style={s.noteText}>Memory is off. These items are kept but not used. Delete them below if you want them gone.</Text>
            </View>
          )}

          {GROUPS.map(g => {
            const list = items.filter(i => i.kind === g.kind);
            if (!list.length) return null;
            return (
              <SettingsSection key={g.kind} label={g.label}>
                {list.map(itemRow)}
              </SettingsSection>
            );
          })}

          {items.length === 0 && (
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>
                {enabled
                  ? 'Nothing remembered yet. As you take quizzes and focus sessions, what you find hard and how you study will show up here.'
                  : 'Nothing remembered. Turn memory on, or add something yourself.'}
              </Text>
            </View>
          )}

          <GlassButton style={s.primaryBtn} onPress={openAdd} activeOpacity={0.85}>
            <Ionicons name="add" size={17} color={C.onDark} />
            <Text style={s.primaryBtnText}>Add something</Text>
          </GlassButton>

          {items.length > 0 && (
            <SettingsSection footnote="Items Anchor noticed are forgotten after 180 days. Items you add or edit are kept until you delete them.">
              <SettingsRow label="Delete all memory" labelStyle={s.danger} onPress={removeAll} chevron={false} />
            </SettingsSection>
          )}
        </>)}
      </ScrollView>

      <BottomSheet
        visible={!!sheet}
        onClose={() => { if (!busy) setSheet(null); }}
        title={sheet?.mode === 'edit' ? `Edit · ${kindLabel(kind)}` : 'Add to memory'}
      >
        {sheet?.mode === 'add' && (<>
          <SheetFieldLabel>Type</SheetFieldLabel>
          <ChipRow
            options={GROUPS.map(g => g.kind)}
            active={kind}
            onSelect={setKind}
            labelOf={kindLabel}
          />
        </>)}

        {needsTopic(kind) && (<>
          <SheetFieldLabel>Topic</SheetFieldLabel>
          <TextInput
            style={s.input}
            value={topic}
            onChangeText={setTopic}
            maxLength={MAX_TOPIC}
            placeholder="e.g. SQL joins"
            placeholderTextColor={C.textSubtle}
            editable={!busy}
            accessibilityLabel="Topic"
          />
        </>)}

        <SheetFieldLabel>What should Anchor remember?</SheetFieldLabel>
        <TextInput
          style={[s.input, s.inputMulti]}
          value={text}
          onChangeText={setText}
          maxLength={MAX_TEXT}
          placeholder={group.placeholder}
          placeholderTextColor={C.textSubtle}
          multiline
          editable={!busy}
          accessibilityLabel="Memory text"
        />
        {sheet?.mode === 'edit' && sheet.item.source === 'inferred' && (
          <Text style={s.hint}>Once you edit it, it's yours: it won't expire or be changed by Anchor.</Text>
        )}

        <GlassButton style={[s.primaryBtn, s.sheetBtn, !canSave && s.btnOff]} onPress={save} disabled={!canSave}>
          {busy ? <ActivityIndicator color={C.onDark} /> : <Text style={s.primaryBtnText}>Save</Text>}
        </GlassButton>
        {sheet?.mode === 'edit' && (
          <TouchableOpacity style={s.forgetBtn} onPress={() => removeOne(sheet.item)} disabled={busy}>
            <Text style={s.danger}>Forget this</Text>
          </TouchableOpacity>
        )}
      </BottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  root:      { flex: 1, backgroundColor: 'transparent' },
  container: { paddingTop: Platform.OS === 'ios' ? 60 : 44, paddingBottom: 48, gap: ui.space.lg },
  header:    { flexDirection: 'row', alignItems: 'center', gap: ui.space.xs, marginBottom: ui.space.lg },
  headerBtn: { width: 40, height: 40, justifyContent: 'center' },
  title:     { fontSize: 26, fontWeight: '700', color: C.ink },
  spinner:   { paddingVertical: ui.space.l6 },

  item: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.md,
    paddingHorizontal: ui.space.xxl, paddingVertical: ui.space.xl,
  },
  itemText:  { flex: 1, minWidth: 0, gap: 2 },
  itemTitle: { fontSize: 14, color: C.ink, lineHeight: 19 },
  itemMeta:  { ...ui.type.caption, color: C.textMuted },

  note: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.md,
    padding: ui.space.xl, borderRadius: ui.radius.lg, backgroundColor: C.neutral.bg,
  },
  noteText: { ...ui.type.bodySm, color: C.neutral.text, flex: 1 },

  emptyBox: {
    padding: ui.space.xxl, borderRadius: ui.radius.lg,
    borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderStrong,
  },
  emptyText: { ...ui.type.bodySm, color: C.textMuted },

  primaryBtn: {
    height: 48, borderRadius: ui.radius.lg, backgroundColor: C.inkStrong, marginTop: ui.space.md,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ui.space.sm,
  },
  primaryBtnText: { fontSize: 14, fontWeight: '600', color: C.onDark },
  sheetBtn:       { height: 52, borderRadius: ui.radius.xl },
  btnOff:         { opacity: 0.5 },
  danger:         { fontSize: 14, fontWeight: '600', color: C.danger.solid },
  forgetBtn:      { alignSelf: 'center', paddingVertical: ui.space.lg },

  input: {
    minHeight: 48, borderRadius: ui.radius.lg, borderWidth: 1, borderColor: C.border,
    paddingHorizontal: ui.space.l3, fontSize: 15, color: C.ink, backgroundColor: C.surfaceSunk,
  },
  inputMulti: { minHeight: 84, paddingTop: ui.space.xl, textAlignVertical: 'top' },
  hint:       { ...ui.type.caption, color: C.textMuted },
});
