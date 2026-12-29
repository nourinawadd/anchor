// The Time sheet: hours and minutes wheels. They change a draft that Done
// saves; closing the sheet any other way keeps the old duration.
import React, { useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import BottomSheet, { type SheetLock } from '../BottomSheet';
import WheelPicker from '../WheelPicker';
import { PrimaryButton } from './StartBar';
import { spacing } from '../../constants/theme';
import { hLight } from '../../utils/haptics';

const HOURS   = Array.from({ length: 9 },  (_, i) => i);   // 0–8 hours
const MINUTES = Array.from({ length: 60 }, (_, i) => i);   // 0–59 min

type Props = {
  visible: boolean;
  minutes: number;
  onClose: () => void;
  onDone: (minutes: number) => void;
};

export default function TimeSheet({ visible, minutes, onClose, onDone }: Props) {
  const lock = useRef<SheetLock>(null);
  const [hour, setHour] = useState(Math.floor(minutes / 60));
  const [min,  setMin]  = useState(minutes % 60);

  // Each time the sheet opens: start from the current duration, with new
  // wheels (they read their value only when they mount).
  const [wasVisible, setWasVisible] = useState(visible);
  const [openId, setOpenId] = useState(0);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setHour(Math.floor(minutes / 60));
      setMin(minutes % 60);
      setOpenId(openId + 1);
    }
  }

  const total = hour * 60 + min;
  const hold = {
    onInteractionStart: () => lock.current?.setLocked(true),
    onInteractionEnd:   () => lock.current?.setLocked(false),
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Time" lockRef={lock}>
      <View key={openId} style={styles.wheels}>
        <WheelPicker values={HOURS}   selectedValue={hour} unit="hours" width={150} onChange={setHour} {...hold} />
        <WheelPicker values={MINUTES} selectedValue={min}  unit="min"   width={150} onChange={setMin}  {...hold} />
      </View>
      <PrimaryButton label="Done" onPress={() => { hLight(); onDone(total); }} disabled={total === 0} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  wheels: { flexDirection: 'row', justifyContent: 'center', marginVertical: spacing.sm },
});
