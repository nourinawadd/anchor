// "How can I help?": the Focus Coach (your focus data), your courses, or the
// assistant that answers about everything.
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Icon, Txt, useUI, type IconName } from '../ui';
import BottomSheet from './BottomSheet';

export type AssistantKind = 'coach' | 'subjects' | 'assistant';

const OPTIONS: { kind: AssistantKind; icon: IconName; title: string; detail: string }[] = [
  { kind: 'coach',     icon: 'bulb', title: 'Focus Coach',  detail: 'Your focus, habits and these insights' },
  { kind: 'subjects',  icon: 'book', title: 'Your courses', detail: 'Chats and materials for each course' },
  { kind: 'assistant', icon: 'chat', title: 'Ask anything', detail: 'Plans, deadlines, focus and notes in one chat' },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  onPick: (kind: AssistantKind) => void;
  /** iOS: the sheet has fully closed. */
  onDismiss: () => void;
};

export default function AssistantChooserSheet({ visible, onClose, onPick, onDismiss }: Props) {
  const c = useUI();
  return (
    <BottomSheet visible={visible} onClose={onClose} onDismiss={onDismiss} title="How can I help?">
      <Card>
        {OPTIONS.map((o, i) => (
          <Pressable
            key={o.kind}
            onPress={() => onPick(o.kind)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.option, i > 0 && { borderTopWidth: 1, borderTopColor: c.hair }, pressed && { opacity: 0.7 }]}
          >
            <View style={styles.icon}><Icon name={o.icon} size={20} weight={1.6} /></View>
            <View style={styles.text}>
              <Txt t="body15">{o.title}</Txt>
              <Txt t="tiny12" tone="muted">{o.detail}</Txt>
            </View>
            <Icon name="next" size={16} />
          </Pressable>
        ))}
      </Card>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingVertical: 4, paddingHorizontal: 16 },
  icon:   { width: 24, alignItems: 'center' },
  text:   { flex: 1, minWidth: 0 },
});
