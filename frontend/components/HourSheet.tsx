// A sheet with one wheel of whole hours: the start nudge and the evening report.
// The wheel changes a draft that Done saves; closing any other way keeps the old hour.
import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, useUI } from '../ui';
import { clockHour } from '../utils/clock';
import { hLight } from '../utils/haptics';
import BottomSheet, { type SheetLock } from './BottomSheet';
import { SheetSubtitle } from './SettingsList';
import WheelPicker from './WheelPicker';

type Props = {
  visible: boolean;
  title: string;
  text: string;
  hours: number[];
  hour: number;
  onClose: () => void;
  onDone: (hour: number) => void;
};

export default function HourSheet({ visible, title, text, hours, hour, onClose, onDone }: Props) {
  const c = useUI();
  const lock = useRef<SheetLock>(null);
  const [draft, setDraft] = useState(hour);

  // Each time it opens, and after a VoiceOver step: a new wheel (it reads its
  // value only when it mounts).
  const [wasVisible, setWasVisible] = useState(visible);
  const [wheelId, setWheelId] = useState(0);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setDraft(hour);
      setWheelId(wheelId + 1);
    }
  }
  const step = (by: number) => {
    const next = hours[hours.indexOf(draft) + by];
    if (next === undefined) return;
    setDraft(next);
    setWheelId(wheelId + 1);
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} lockRef={lock}>
      <SheetSubtitle>{text}</SheetSubtitle>
      <Card>
        <View
          style={styles.body}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={title}
          accessibilityValue={{ text: clockHour(draft) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={e => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          <View style={[styles.band, { borderColor: c.line, backgroundColor: c.water }]} />
          <View key={wheelId} style={styles.wheel}>
            <WheelPicker
              values={hours}
              selectedValue={draft}
              onChange={setDraft}
              labelOf={clockHour}
              onInteractionStart={() => lock.current?.setLocked(true)}
              onInteractionEnd={() => lock.current?.setLocked(false)}
            />
          </View>
        </View>
      </Card>
      <Button label="Done" onPress={() => { hLight(); onDone(draft); }} />
    </BottomSheet>
  );
}

// The same frame as the Time sheet of New session.
const styles = StyleSheet.create({
  body:  { paddingVertical: 4, paddingHorizontal: 24 },
  band:  { position: 'absolute', left: 10, right: 10, top: 38, height: 44, borderWidth: 1, borderRadius: 14 },
  wheel: { flexDirection: 'row' },
});
