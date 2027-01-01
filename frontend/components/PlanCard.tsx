// The water card of a study plan: what it is, why it looks like this, and three
// numbers in the water. The Planner and the draft of a new plan.
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Card, Compass, Stars, Txt, Water, type Star } from '../ui';

const WATER = 84;

type Props = {
  label?: string;
  /** Instead of a label, when there is no plan. */
  title?: string;
  text?: string;
  /** Small words after the label. */
  source?: string;
  /** Three of them. */
  numbers?: { value: string; label: string }[];
  /** Night only. */
  stars: Star[];
};

export default function PlanCard({ label, title, text, source, numbers, stars }: Props) {
  return (
    <Card>
      <Stars at={stars} />
      <View style={styles.inside}>
        <Water tall={WATER} style={styles.water} />
        <Compass size={66} style={styles.compass} />
        <View style={styles.text}>
          {!!label && (
            <View style={styles.label}>
              <Txt t="label13">{label}</Txt>
              {!!source && <Txt t="tiny12" tone="muted">{source}</Txt>}
            </View>
          )}
          {!!title && <Txt t="head21">{title}</Txt>}
          {!!text && <Txt t="body14" style={styles.why}>{text}</Txt>}
        </View>
        {numbers && (
          <View style={styles.numbers}>
            {numbers.map((n, i) => (
              <View key={i} style={WIDTHS[i]} accessible accessibilityLabel={`${n.value} ${n.label}`}>
                <Txt t="head21" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{n.value}</Txt>
                <Txt t="tiny12" numberOfLines={1}>{n.label}</Txt>
              </View>
            ))}
          </View>
        )}
      </View>
    </Card>
  );
}

/** "Couldn't load it. Tap to try again.", or, without onPress, that there is nothing. */
export function MessageCard({ children, onPress }: { children: string; onPress?: () => void }) {
  const card = <Card style={styles.message}><Txt t="body14" tone="muted" center>{children}</Txt></Card>;
  if (!onPress) return card;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.7 }}>
      {card}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 8 between the text and the water.
  inside:  { minHeight: 190, paddingTop: 14, paddingHorizontal: 16, paddingBottom: WATER + 8 },
  // Pinned to both edges: the water's own 100% width leaves out this box's side padding.
  water:   { position: 'absolute', left: 0, right: 0, bottom: 0, width: 'auto' },
  compass: { position: 'absolute', right: 14, top: 14 },
  text:    { gap: 6, maxWidth: 246, marginRight: 68 },
  label:   { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  why:     { lineHeight: 20 },
  numbers: { position: 'absolute', left: 16, right: 16, bottom: 12, flexDirection: 'row', gap: 10 },
  message: { padding: 16 },
});
const WIDTHS = [{ width: 76, paddingTop: 2 }, { flex: 1, paddingTop: 2 }, { width: 60, paddingTop: 2 }];
