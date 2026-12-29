// The category step: pick, add, rename or delete a category. The screen does
// the requests; each handler resolves to whether it worked.
import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Card from '../Card';
import SectionLabel from '../SectionLabel';
import { GlassButton } from '../Glass';
import { colors, spacing, radii, fontSize } from '../../constants/theme';
import type { SessionCategory } from '../../store/user';

type Props = {
  categories: SessionCategory[];
  sidePadding: number;
  deletingId: string | null;
  onSelect: (cat: SessionCategory) => void;
  onCreate: (name: string) => Promise<boolean>;
  onRename: (cat: SessionCategory, name: string) => Promise<boolean>;
  onDelete: (cat: SessionCategory) => void;
};

export default function CategoryStep({ categories, sidePadding, deletingId, onSelect, onCreate, onRename, onDelete }: Props) {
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

  return (
    <ScrollView contentContainerStyle={[styles.body, { paddingHorizontal: spacing.xl + sidePadding }]} showsVerticalScrollIndicator={false}>
      <SectionLabel noTopMargin>Your Categories</SectionLabel>

      {categories.length === 0 ? (
        <Text style={styles.emptyText}>No categories yet. Create one to get started!</Text>
      ) : (
        <View style={styles.categoryGrid}>
          {categories.map(cat => (
            <View key={cat.id} style={styles.categoryCard}>
              {editingId === cat.id ? (
                <View style={styles.categoryEditWrap}>
                  <TextInput
                    style={styles.categoryEditInput}
                    value={editName}
                    onChangeText={setEditName}
                    autoFocus
                    maxLength={100}
                    editable={!saving}
                  />
                  <View style={styles.categoryEditActions}>
                    <TouchableOpacity style={styles.categoryEditBtn} onPress={() => saveEdit(cat)} disabled={saving} hitSlop={8}>
                      <Ionicons name="checkmark" size={20} color={colors.success} />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.categoryEditBtn} onPress={cancelEdit} disabled={saving} hitSlop={8}>
                      <Ionicons name="close" size={20} color={colors.muted} />
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <>
                  <TouchableOpacity style={styles.categoryCardBody} onPress={() => onSelect(cat)} activeOpacity={0.75}>
                    <Ionicons name="folder" size={32} color={colors.ink} />
                    <Text style={styles.categoryName}>{cat.name}</Text>
                  </TouchableOpacity>
                  <View style={styles.categoryCardActions}>
                    <GlassButton style={styles.categoryActionBtn} onPress={() => startEdit(cat)} activeOpacity={0.7}>
                      <Text style={styles.categoryActionBtnText}>Rename</Text>
                    </GlassButton>
                    <GlassButton
                      style={styles.categoryActionBtn}
                      onPress={() => onDelete(cat)}
                      disabled={deletingId === cat.id}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.categoryActionBtnText, styles.categoryActionBtnTextDanger]}>Delete</Text>
                    </GlassButton>
                  </View>
                </>
              )}
            </View>
          ))}
        </View>
      )}

      <SectionLabel>Create New Category</SectionLabel>
      {categories.length >= 3 ? (
        <Text style={styles.emptyText}>You've reached the maximum of 3 categories.</Text>
      ) : (
        <Card style={styles.createCard} padding={spacing.md}>
          <TextInput
            style={styles.input}
            placeholder="Category name (e.g., Work, Fitness, Learning)"
            placeholderTextColor={colors.muted}
            value={newName}
            onChangeText={setNewName}
            editable={!creating}
            maxLength={100}
          />
          <GlassButton
            style={[styles.createBtn, creating && styles.createBtnDisabled]}
            onPress={create}
            disabled={creating}
            activeOpacity={0.8}
          >
            <Text style={styles.createBtnText}>{creating ? 'Creating...' : 'Create Category'}</Text>
          </GlassButton>
        </Card>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: spacing.sm },

  emptyText: { fontSize: fontSize.md, color: colors.muted, textAlign: 'center', marginTop: spacing.lg },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.lg },
  categoryCard: {
    flex: 0.45,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.border,
    borderRadius: radii.lg,
  },
  categoryCardActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  categoryActionBtn: {
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.card,
  },
  categoryActionBtnText: { fontSize: fontSize.xs, fontWeight: '600', color: colors.inkSoft },
  categoryActionBtnTextDanger: { color: colors.danger },
  categoryCardBody: { alignItems: 'center', justifyContent: 'center' },
  categoryName: { fontSize: fontSize.md, fontWeight: '600', color: colors.ink, marginTop: spacing.sm },

  categoryEditWrap: { alignItems: 'center' },
  categoryEditInput: {
    width: '100%',
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radii.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    fontSize: fontSize.md,
    color: colors.ink,
    backgroundColor: colors.card,
    textAlign: 'center',
  },
  categoryEditActions: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.sm },
  categoryEditBtn: { padding: spacing.xs },

  createCard: { marginBottom: spacing.lg },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.md,
    color: colors.ink,
    marginBottom: spacing.md,
  },
  createBtn: {
    backgroundColor: colors.ink,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  createBtnDisabled: { opacity: 0.6 },
  createBtnText: { color: colors.white, fontSize: fontSize.md, fontWeight: '600' },
});
