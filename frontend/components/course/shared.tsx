// What the course screens share: the header of a course, its chats and its
// quizzes, and the rows, empty and error states of the CourseScreen tabs.
import React from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NavProps } from '../../App';
import { toDateStr } from '../../store/sessions';
import { Card, GUTTER, Icon, LetterTile, RoundButton, SmallRound, Txt, subjectColor, useUI, type IconName } from '../../ui';
import { dayMonth, daysBetween } from '../../utils/dates';
import { hLight } from '../../utils/haptics';
import { useResponsive } from '../../utils/responsive';
import { MessageCard } from '../PlanCard';

/** Back, the course's letter, a title and a small line under it. */
export function CourseHeader({ nav, courseId, title, small, right }: {
  nav: NavProps; courseId: string; title: string; small: string; right?: React.ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const categories = nav.user.categories ?? [];
  const course = categories.find(x => x.id === courseId);
  return (
    <View style={[st.header, { paddingTop: top + 9, paddingHorizontal: GUTTER + sidePadding }]}>
      {nav.canGoBack && <RoundButton icon="back" label="Back" onPress={nav.goBack} />}
      <LetterTile letter={course?.name ?? '?'} color={subjectColor(courseId, categories)} size={40} />
      <View style={st.grow}>
        <Txt t="chat18" numberOfLines={1} accessibilityRole="header">{title}</Txt>
        <Txt t="tiny12" tone="muted" numberOfLines={1}>{small}</Txt>
      </View>
      {right}
    </View>
  );
}

/**
 * A chat, a file or a quiz in a tab's card, with a trash button at the end.
 * Opening and deleting are two buttons, so VoiceOver reaches both.
 */
export function ItemRow({ icon, title, detail, failed, first, onPress, onDelete }: {
  icon: IconName; title: string; detail: string; failed?: boolean; first?: boolean;
  onPress?: () => void; onDelete: () => void;
}) {
  const c = useUI();
  return (
    <View style={[st.row, !first && { borderTopWidth: 1, borderTopColor: c.hair }]}>
      <Pressable
        onPress={onPress && (() => { hLight(); onPress(); })}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${title}, ${detail}`}
        style={({ pressed }) => [st.open, pressed && onPress && { opacity: 0.7 }]}
      >
        <View style={st.icon}><Icon name={icon} size={20} weight={1.6} /></View>
        <View style={st.grow}>
          <Txt t="body15" numberOfLines={1}>{title}</Txt>
          <Txt t="small13" tone={failed ? 'danger' : 'muted'} numberOfLines={2}>{detail}</Txt>
        </View>
      </Pressable>
      <SmallRound icon="trash" label={`Delete ${title}`} onPress={onDelete} />
    </View>
  );
}

export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <Card style={st.empty}>
      <Txt t="head17" center>{title}</Txt>
      <Txt t="body14" tone="muted" center>{text}</Txt>
    </Card>
  );
}

export function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return <MessageCard onPress={onRetry}>{`${text} Tap to try again.`}</MessageCard>;
}

export function Loading() {
  return <ActivityIndicator color={useUI().muted} style={st.loading} />;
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
  const day = toDateStr(d);
  const ago = daysBetween(day, toDateStr(new Date()));
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : dayMonth(day);
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const st = StyleSheet.create({
  header:  { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow:    { flex: 1, minWidth: 0 },
  row:     { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingRight: 8 },
  open:    { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, paddingLeft: 16 },
  icon:    { width: 24, alignItems: 'center' },
  empty:   { padding: 20, gap: 6 },
  loading: { paddingVertical: 24 },
});
