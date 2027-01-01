// frontend/screens/MemoryScreen.tsx
// "My memory", pushed from Settings: what the AI study features remember about
// how the student studies (docs/study-frontend.md §7). Off by default.
//
// The switch is consent: turning it off stops memory being used or added to,
// but keeps the items (the student deletes them here). Inferred items come
// from quiz scores and sessions — never chats — and expire after 180 days;
// items the student adds or edits are theirs and never expire.
import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BottomSheet from '../components/BottomSheet';
import {
  SettingsSection, SettingsRow, SwitchRow, ChipRow, SheetFieldLabel,
} from '../components/SettingsList';
import { NavProps } from '../App';
import { Empty, LoadError, Loading } from '../components/course/shared';
import { useResponsive } from '../utils/responsive';
import { hLight, hSuccess } from '../utils/haptics';
import {
  getMemory, setMemoryEnabled, addMemory, editMemory, deleteMemory, deleteAllMemory,
  type MemoryItem, type MemoryKind,
} from '../api/study';
import {
  Button, Card, Field, GUTTER, LinkButton, Note, Section, SettingRow, SubHeader, Txt, useUI,
} from '../ui';

const MAX_TEXT = 160, MAX_TOPIC = 80;

const GROUPS: { kind: MemoryKind; label: string; add: string; placeholder: string }[] = [
  { kind: 'weak_topic',     label: 'Finds hard',  add: 'Finds hard',  placeholder: 'e.g. I mix up left and right joins' },
  { kind: 'mastered_topic', label: 'Knows well',  add: 'Knows well',  placeholder: 'e.g. I know normalization well' },
  { kind: 'preference',     label: 'Preferences', add: 'Preference',  placeholder: 'e.g. I like short examples first' },
  { kind: 'goal',           label: 'Goals',       add: 'Goal',        placeholder: 'e.g. Get an A in Databases' },
];
const needsTopic = (k: MemoryKind) => k === 'weak_topic' || k === 'mastered_topic';
const kindLabel = (k: MemoryKind) => GROUPS.find(g => g.kind === k)!.add;

type Sheet =
  | { mode: 'add' }
  | { mode: 'edit'; item: MemoryItem };

export default function MemoryScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top, bottom } = useSafeAreaInsets();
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

  /** Its topic, when the text doesn't say it, and where it comes from. */
  const itemDetail = (item: MemoryItem) => [
    item.topic && !item.text.toLowerCase().includes(item.topic.toLowerCase()) && `Topic: ${item.topic}`,
    item.source === 'inferred'
      ? (item.evidence ? `Based on: ${item.evidence}` : 'Noticed from your quizzes and sessions')
      : 'Added by you',
  ].filter(Boolean).join('\n');

  const group = GROUPS.find(g => g.kind === kind)!;

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: Math.max(34, bottom) + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
      >
        <SubHeader title="My memory" onBack={nav.goBack} top={top} />

        <View style={s.column}>
          {enabled === null && !loadErr && <Loading />}
          {loadErr && <LoadError text="Couldn't load your memory." onRetry={load} />}

          {enabled !== null && (<>
            <SettingsSection footnote="Anchor remembers topics you find hard and how you like to study. It learns from quiz scores and sessions, never from your chats.">
              <SwitchRow label="Remember how I study" value={enabled} onChange={toggle} />
            </SettingsSection>

            {!enabled && items.length > 0 && (
              <Note icon="pause">Memory is off. These items are kept but not used. Delete them below if you want them gone.</Note>
            )}

            {GROUPS.map(g => {
              const list = items.filter(i => i.kind === g.kind);
              if (!list.length) return null;
              return (
                <Section key={g.kind} title={g.label}>
                  <Card>
                    {list.map((item, i) => (
                      <SettingRow
                        key={item.id}
                        first={i === 0}
                        tall={56}
                        label={item.text}
                        small={itemDetail(item)}
                        onPress={() => openEdit(item)}
                        accessibilityLabel={`${item.text}. Edit`}
                      />
                    ))}
                  </Card>
                </Section>
              );
            })}

            {items.length === 0 && (enabled
              ? <Empty title="Nothing remembered yet" text="As you take quizzes and focus sessions, what you find hard and how you study will show up here." />
              : <Empty title="Nothing remembered" text="Turn memory on, or add something yourself." />
            )}

            <Button kind="secondary" icon="plus" label="Add something" onPress={openAdd} />

            {items.length > 0 && (
              <SettingsSection footnote="What Anchor noticed is forgotten after 180 days. What you add stays until you delete it.">
                <SettingsRow label="Delete all memory" labelStyle={{ color: c.danger }} onPress={removeAll} chevron={false} />
              </SettingsSection>
            )}
          </>)}
        </View>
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
            columns={2}
          />
        </>)}

        {needsTopic(kind) && (
          <Field
            label="Topic"
            value={topic}
            onChangeText={setTopic}
            maxLength={MAX_TOPIC}
            placeholder="e.g. SQL joins"
            editable={!busy}
          />
        )}

        <Field
          label="What should Anchor remember?"
          tall={84}
          value={text}
          onChangeText={setText}
          maxLength={MAX_TEXT}
          placeholder={group.placeholder}
          editable={!busy}
          accessibilityLabel="Memory text"
        />
        {sheet?.mode === 'edit' && sheet.item.source === 'inferred' && (
          <Txt t="tiny12" tone="muted">Once you edit it, it's yours: it won't expire or be changed by Anchor.</Txt>
        )}

        <Button label="Save" onPress={save} busy={busy} disabled={!canSave && !busy} />
        {sheet?.mode === 'edit' && (
          <View style={s.forget}>
            <LinkButton tone="danger" label="Forget this" onPress={() => removeOne(sheet.item)} disabled={busy} />
          </View>
        )}
      </BottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1 },
  column: { paddingTop: 16, paddingHorizontal: GUTTER, gap: 16 },
  forget: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
