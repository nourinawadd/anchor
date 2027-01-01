// Every bottom sheet: the scrim, the frame, the handle, the title and the close
// button of the design (ui/kit/surfaces).
// Swipe down anywhere on the card to close it, as in iOS (useSheetDrag).
import React, { useEffect, useImperativeHandle, useRef } from 'react';
import {
  TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Animated, View,
  type ScrollView,
} from 'react-native';
import AppModal from './AppModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetHead, sheetBody, useSheetFrame, useUI } from '../ui';
import { useSheetDrag } from './useSheetDrag';

/** Turns the sheet's own scrolling and swipe-to-close off while a wheel inside it is held. */
export type SheetLock = { setLocked: (locked: boolean) => void };

const DOUBLE_TAP_MS = 400;

type Props = {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** Optional: only a sheet that holds a wheel needs it. */
  lockRef?: React.Ref<SheetLock>;
  /** iOS: the sheet has fully closed, so something else can be presented now. */
  onDismiss?: () => void;
};

// Every sheet lifts above the keyboard (KeyboardAvoidingView) and scrolls when
// it doesn't fit, so an input and its button are never hidden behind the
// keyboard. Taps on buttons work while the keyboard is up ("handled").
export default function BottomSheet({ visible, onClose, title, children, lockRef, onDismiss }: Props) {
  const c = useUI();
  const frame = useSheetFrame();
  const { bottom } = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const drag = useSheetDrag(visible, onClose, scrollRef);

  // The second tap of a double tap on what opened the sheet lands here: it must not close it.
  const openedAt = useRef(0);
  useEffect(() => { if (visible) openedAt.current = Date.now(); }, [visible]);
  const onBackdrop = () => { if (Date.now() - openedAt.current > DOUBLE_TAP_MS) onClose(); };

  // setNativeProps, not state: it applies at once, with no re-render while the
  // finger is already moving the wheel.
  useImperativeHandle(lockRef, () => ({
    setLocked: locked => {
      drag.setLocked(locked);
      scrollRef.current?.setNativeProps({ scrollEnabled: !locked && drag.canScroll() });
    },
  }));

  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismiss}>
      <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={[styles.scrim, { backgroundColor: c.scrim, opacity: drag.backdropOpacity }]} pointerEvents="none" />
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onBackdrop} accessibilityLabel="Close" activeOpacity={1} />
        <Animated.View
          style={[frame, styles.sheet, { transform: [{ translateY: drag.sheetY }] }]}
          {...drag.sheetProps}
        >
          <View style={styles.inside} {...drag.holdProps}>
          <SheetHead title={title} onClose={onClose} handle={drag.handleHandlers} />
          <Animated.ScrollView
            ref={scrollRef}
            style={{ transform: [{ translateY: drag.scrollShift }] }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            {...drag.scrollProps}
          >
            <View style={sheetBody(bottom)} {...drag.holdProps}>{children}</View>
          </Animated.ScrollView>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  wrap:  { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFillObject },
  sheet: { maxHeight: '94%' },
  inside: { flexShrink: 1 },
});
