// Bottom sheet from the "AI Insights + Study" design: dimmed backdrop, white
// sheet with 24-pt top corners, grabber, bold title and a round close button.
// Swipe down anywhere on the card to close it, as in iOS (useSheetDrag).
import React, { useImperativeHandle, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Modal, KeyboardAvoidingView, Platform, Animated,
  type ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ui } from '../constants/theme';
import { useSheetDrag } from './useSheetDrag';
import { GlassButton, GlassFill, glassAvailable } from './Glass';

// Sheets are glass tinted with the sheet white, more opaque than a card so
// their text stays crisp over the dimmed screen.
const SHEET_GLASS = 0.82;

/** Turns the sheet's own scrolling and swipe-to-close off while a wheel inside it is held. */
export type SheetLock = { setLocked: (locked: boolean) => void };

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
  const drag = useSheetDrag(visible, onClose);
  const scrollRef = useRef<ScrollView>(null);

  // setNativeProps, not state: it applies at once, with no re-render while the
  // finger is already moving the wheel.
  useImperativeHandle(lockRef, () => ({
    setLocked: locked => {
      drag.setLocked(locked);
      scrollRef.current?.setNativeProps({ scrollEnabled: !locked });
    },
  }));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismiss}>
      <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={[styles.scrim, { opacity: drag.backdropOpacity }]} pointerEvents="none" />
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" activeOpacity={1} />
        <Animated.View
          style={[styles.sheet, glassAvailable() && styles.sheetGlass, { transform: [{ translateY: drag.sheetY }] }]}
          {...drag.sheetProps}
        >
          <GlassFill color={C.surface} alpha={SHEET_GLASS} radius={styles.sheetRadius} />
          <View style={styles.head} {...drag.handleHandlers}>
            <View style={styles.grabber} />
            <View style={styles.titleRow}>
              <Text style={styles.title}>{title}</Text>
              <GlassButton style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
                <Ionicons name="close" size={18} color={ui.color.ink} />
              </GlassButton>
            </View>
          </View>
          <Animated.ScrollView
            ref={scrollRef}
            style={{ transform: [{ translateY: drag.scrollShift }] }}
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            {...drag.scrollProps}
          >
            {children}
          </Animated.ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const C = ui.color;

const styles = StyleSheet.create({
  wrap:  { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: C.scrim },
  sheet: {
    maxHeight: '94%', backgroundColor: C.surface,
    borderTopLeftRadius: ui.radius.sheet, borderTopRightRadius: ui.radius.sheet,
  },
  sheetGlass:  { backgroundColor: 'transparent' },   // iOS 26: the GlassFill draws the surface
  sheetRadius: { borderTopLeftRadius: ui.radius.sheet, borderTopRightRadius: ui.radius.sheet },
  head:     { paddingTop: ui.space.lg, paddingHorizontal: ui.space.l5, gap: ui.space.xl },
  body:     { paddingTop: ui.space.xl, paddingHorizontal: ui.space.l5, paddingBottom: 36, gap: ui.space.xl },
  grabber:  { width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title:    { ...ui.type.sheetTitle, color: C.ink },
  closeBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: C.ground,
    alignItems: 'center', justifyContent: 'center',
  },
});
