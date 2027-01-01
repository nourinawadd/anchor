// The category step: pick, add, rename or delete a category. The screen does
// the requests; each handler resolves to whether it worked.
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Field, GUTTER, Icon, Section, Txt, subjectColor, useUI } from '../../ui';
import type { SessionCategory } from '../../store/user';

const MAX = 3;

type Props = {
  categories: SessionCategory[];
  /** How many sessions each category has, by id. */
  counts: Record<string, number>;
  sidePadding: number;
  deletingId: string | null;
  onSelect: (cat: SessionCategory) => void;
  onCreate: (name: string) => Promise<boolean>;
  onRename: (cat: SessionCategory, name: string) => Promise<boolean>;
  onDelete: (cat: SessionCategory) => void;
};

export default function CategoryStep({ categories, counts, sidePadding, deletingId, onSelect, onCreate, onRename, onDelete }: Props) {
  const c = useUI();
  const [newName,   setNewName]   = useState('');
  const [creating,  setCreating]  = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName,  setEditName]  = useState('');
  const [saving,    setSaving]    = useState(false);

  const create = async () => {
    setCreating(true);
    const ok = await onCreate(newName);
    setCreating(false);
    if (ok) setNewName('');
  };
  const startEdit  = (cat: SessionCategory) => { setEditingId(cat.id); setEditName(cat.name); };
  const cancelEdit = () => { setEditingId(null); setEditName(''); };
  const saveEdit   = async (cat: SessionCategory) => {
    setSaving(true);
    const ok = await onRename(cat, editName);
    setSaving(false);
    if (ok) cancelEdit();
  };

  // Two in a row; the third is as wide as the others.
  const rows = [categories.slice(0, 2), categories.slice(2)].filter(row => row.length > 0);

  const tile = (cat: SessionCategory) => {
    const editing = editingId === cat.id;
    const tint = { backgroundColor: c.subject[subjectColor(cat.id, categories)].tint };
    const count = counts[cat.id] ?? 0;
    return (
      <Card key={cat.id} style={styles.tile}>
        {editing ? (
          <View style={[styles.top, tint]}>
            <Icon name="folder" size={26} weight={1.5} />
            <Field
              value={editName}
              onChangeText={setEditName}
              autoFocus
              maxLength={100}
              editable={!saving}
              accessibilityLabel="Category name"
            />
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.top, tint, pressed && styles.pressed]}
            onPress={() => onSelect(cat)}
            accessibilityRole="button"
          >
            <Icon name="folder" size={26} weight={1.5} />
            <View>
              <Txt t="body16" numberOfLines={1}>{cat.name}</Txt>
              <Txt t="tiny12" tone="muted">{count} {count === 1 ? 'session' : 'sessions'}</Txt>
            </View>
          </Pressable>
        )}
        <View style={[styles.actions, { borderTopColor: c.hair }]}>
          {editing ? (
            <>
              <Action label="Save" name={cat.name} disabled={saving} onPress={() => saveEdit(cat)} />
              <Action label="Cancel" name={cat.name} disabled={saving} onPress={cancelEdit} second />
            </>
          ) : (
            <>
              <Action label="Rename" name={cat.name} onPress={() => startEdit(cat)} />
              <Action label="Delete" name={cat.name} danger disabled={deletingId === cat.id} onPress={() => onDelete(cat)} second />
            </>
          )}
        </View>
      </Card>
    );
  };

  return (
    <ScrollView
      contentContainerStyle={[styles.body, { paddingHorizontal: GUTTER + sidePadding }]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Section title="Your categories">
        {categories.length === 0 ? (
          <Card style={styles.empty}>
            <Txt t="head17" center>No categories yet</Txt>
            <Txt t="body14" tone="muted" center>Create one to get started!</Txt>
          </Card>
        ) : (
          <View style={styles.grid}>
            {rows.map((row, i) => (
              <View key={i} style={styles.gridRow}>
                {row.map(tile)}
                {i > 0 && row.length === 1 && <View style={styles.tile} />}
              </View>
            ))}
          </View>
        )}
      </Section>

      {categories.length >= MAX ? (
        <Section title="Create a new category">
          <Card style={styles.empty}>
            <Txt t="body14" tone="muted" center>You've reached the maximum of {MAX} categories.</Txt>
          </Card>
        </Section>
      ) : (
        <Section title="Create a new category" foot={`You can have up to ${MAX} categories.`}>
          <Card style={styles.create}>
            <Field
              label="Category name"
              placeholder="e.g. Work, Fitness, Learning"
              value={newName}
              onChangeText={setNewName}
              editable={!creating}
              maxLength={100}
            />
            <Button kind="secondary" label="Create category" busy={creating} onPress={create} />
          </Card>
        </Section>
      )}
    </ScrollView>
  );
}

/** One of the two buttons under a category. */
function Action({ label, name, danger, second, disabled, onPress }: {
  label: string; name: string; danger?: boolean; second?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const c = useUI();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.action, second && { borderLeftWidth: 1, borderLeftColor: c.hair },
        { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${name}`}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Txt t="small13" tone={danger ? 'danger' : 'ink'}>{label}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body:    { paddingTop: 16, paddingBottom: 34, gap: 20 },
  grid:    { gap: 12 },
  gridRow: { flexDirection: 'row', gap: 12 },
  tile:    { flex: 1 },
  top:     { minHeight: 104, justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 16 },
  pressed: { opacity: 0.7 },
  actions: { flexDirection: 'row', borderTopWidth: 1 },
  action:  { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  empty:   { padding: 20, gap: 4 },
  create:  { padding: 16, gap: 14 },
});
