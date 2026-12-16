// frontend/components/course/shared.tsx
// Pieces shared by the CourseScreen tabs (Chats, Materials, Quizzes): row,
// empty / error states and buttons, in the same look as the Plan tab.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ui } from '../../constants/theme';
import Card from '../Card';
import { GlassButton } from '../Glass';
import { hLight } from '../../utils/haptics';

const C = ui.color;

type IconName = keyof typeof Ionicons.glyphMap;

/** One list row: icon tile, title, meta line(s), optional trash button. */
export function Row({
  icon, title, meta, metaColor, busy, onPress, onDelete, deleteLabel,
}: {
  icon: IconName; title: string; meta?: React.ReactNode; metaColor?: string; busy?: boolean;
  onPress?: () => void; onDelete?: () => void; deleteLabel?: string;
}) {
  const body = (
    <Card flat padding={0} style={s.row}>
      <View style={s.rowIcon}><Ionicons name={icon} size={18} color={C.plan.text} /></View>
      <View style={s.rowText}>
        <Text style={s.rowTitle} numberOfLines={1}>{title}</Text>
        {meta != null && (
          <View style={s.rowMetaLine}>
            {busy && <ActivityIndicator size="small" color={C.textMuted} />}
            <Text style={[s.meta, metaColor ? { color: metaColor } : null]} numberOfLines={2}>{meta}</Text>
          </View>
        )}
      </View>
      {onDelete && (
        <TouchableOpacity style={s.trash} onPress={onDelete} accessibilityLabel={deleteLabel ?? `Delete ${title}`} hitSlop={8}>
          <Ionicons name="trash-outline" size={18} color={C.textMuted} />
        </TouchableOpacity>
      )}
    </Card>
  );
  if (!onPress) return body;
  return (
    <TouchableOpacity onPress={() => { hLight(); onPress(); }} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={title}>
      {body}
    </TouchableOpacity>
  );
}

export function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={s.emptyBig}>
      <View style={s.emptyIcon}><Ionicons name={icon} size={20} color={C.plan.text} /></View>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyText}>{text}</Text>
    </View>
  );
}

export function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <TouchableOpacity style={s.emptyBox} onPress={onRetry} accessibilityRole="button">
      <Text style={s.boxText}>{text} Tap to try again.</Text>
    </TouchableOpacity>
  );
}

export function Loading() {
  return <ActivityIndicator color={C.textMuted} style={s.spinner} />;
}

export function PrimaryButton({
  icon, label, onPress, disabled, busy, style,
}: { icon?: IconName; label: string; onPress: () => void; disabled?: boolean; busy?: boolean; style?: any }) {
  return (
    <GlassButton
      style={[s.primaryBtn, (disabled || busy) && s.btnOff, style]}
      onPress={() => { hLight(); onPress(); }}
      disabled={disabled || busy}
      activeOpacity={0.85}
    >
      {busy ? <ActivityIndicator color={C.onDark} /> : (
        <>
          {icon && <Ionicons name={icon} size={17} color={C.onDark} />}
          <Text style={s.primaryBtnText}>{label}</Text>
        </>
      )}
    </GlassButton>
  );
}

/** "Delete X?" confirm, then run the delete. */
export function confirmDelete(title: string, text: string, run: () => Promise<void>) {
  Alert.alert(title, text, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { run().catch((e: any) => Alert.alert("Couldn't delete it", e?.message || 'Please try again.')); } },
  ]);
}

/** "Today", "Yesterday" or "12 Dec". */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const s = StyleSheet.create({
  row:         { flexDirection: 'row', alignItems: 'center', gap: ui.space.xl, paddingVertical: ui.space.xl, paddingHorizontal: ui.space.xxl },
  rowIcon:     { width: 36, height: 36, borderRadius: ui.radius.sm, backgroundColor: C.plan.bg, alignItems: 'center', justifyContent: 'center' },
  rowText:     { flex: 1, minWidth: 0 },
  rowTitle:    { ...ui.type.itemTitle, color: C.ink },
  rowMetaLine: { flexDirection: 'row', alignItems: 'center', gap: ui.space.sm, marginTop: ui.space.xs },
  meta:        { ...ui.type.caption, color: C.textMuted, flexShrink: 1 },
  trash:       { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },

  emptyBig: {
    alignItems: 'center', gap: ui.space.md, paddingVertical: ui.space.l6, paddingHorizontal: ui.space.l5,
    borderRadius: ui.radius.xl, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.textSubtle,
  },
  emptyIcon:  { width: 44, height: 44, borderRadius: ui.radius.md, backgroundColor: C.plan.bg, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { ...ui.type.itemTitle, color: C.ink },
  emptyText:  { ...ui.type.bodySm, color: C.textMuted, textAlign: 'center' },

  emptyBox: {
    padding: ui.space.xxl, borderRadius: ui.radius.lg,
    borderWidth: 1, borderStyle: 'dashed', borderColor: C.borderStrong,
  },
  boxText: { ...ui.type.bodySm, color: C.textMuted },
  spinner: { paddingVertical: ui.space.l3 },

  note: {
    flexDirection: 'row', alignItems: 'center', gap: ui.space.md,
    padding: ui.space.xl, borderRadius: ui.radius.lg, backgroundColor: C.plan.bg,
  },
  noteText: { ...ui.type.bodySm, color: C.plan.text, flex: 1 },

  primaryBtn: {
    height: 48, borderRadius: ui.radius.lg, backgroundColor: C.inkStrong,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: ui.space.sm,
  },
  primaryBtnText: { fontSize: 14, fontWeight: '600', color: C.onDark },
  btnOff:         { opacity: 0.5 },
});
