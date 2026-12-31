// The dial with − and + on each side. The screen decides what they change
// (minutes, or Pomodoro rounds) and what tapping the dial opens. The water
// doesn't follow the minutes.
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { RoundButton, TimerDial, Txt } from '../../ui';
import { hSelection } from '../../utils/haptics';
import { formatMinutes } from '../../utils/sessionSetup';

type Props = {
  minutes: number;
  /** Small line under "min", e.g. "2 × 25 min". */
  caption?: string;
  /** How high the water stands (TimerDial). */
  level: number;
  /** What − and + change, for VoiceOver: "duration" or "rounds". */
  stepName: string;
  canDecrease: boolean;
  canIncrease: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
  onPress: () => void;
  ringLabel: string;
};

export default function DurationDial({
  minutes, caption, level, stepName, canDecrease, canIncrease, onDecrease, onIncrease, onPress, ringLabel,
}: Props) {
  return (
    <View style={styles.row}>
      <RoundButton lifted icon="minus" label={`Decrease ${stepName}`} disabled={!canDecrease} onPress={() => { hSelection(); onDecrease(); }} />
      <Pressable
        style={({ pressed }) => [styles.dial, pressed && styles.pressed]}
        onPress={() => { hSelection(); onPress(); }}
        accessibilityRole="button"
        accessibilityLabel={`${ringLabel}, ${formatMinutes(minutes)}`}
      >
        <View style={styles.picture}><TimerDial width={226} level={level} /></View>
        <View style={styles.number}>
          <Txt t="timer58" center allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{minutes}</Txt>
        </View>
        <View style={styles.unit}>
          <Txt t="body15" center>min</Txt>
          {!!caption && <Txt t="tiny12" tone="muted" center numberOfLines={1}>{caption}</Txt>}
        </View>
      </Pressable>
      <RoundButton lifted icon="plus" label={`Increase ${stepName}`} disabled={!canIncrease} onPress={() => { hSelection(); onIncrease(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  row:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 14, marginBottom: -8 },
  dial:    { width: 226, height: 238 },
  pressed: { opacity: 0.8 },
  picture: { position: 'absolute', left: 0, top: -23.33 },   // the anchor sticks out above the box
  number:  { position: 'absolute', left: 30, right: 30, top: 60 },
  unit:    { position: 'absolute', left: 30, right: 30, top: 143, gap: 4 },
});
