// Swipe-left-to-delete for a list row, like iOS Mail: a red "Delete" action
// sits behind the row. A short swipe snaps open to show it; a swipe past 55 %
// of the row deletes straight away. PanResponder + Animated only (no
// react-native-gesture-handler in this build).
//
// The parent owns the state: which row is open (only one at a time) and which
// row is collapsing. Deleting asks the parent (onRequestDelete); the parent
// sets `collapsing`, the row shrinks to nothing, then calls onCollapsed.
import React, { useEffect, useRef } from 'react';
import {
  Text, TouchableOpacity, Animated, PanResponder, StyleSheet, type LayoutChangeEvent,
} from 'react-native';
import { ui } from '../constants/theme';

const ACTION_W  = 84;     // the revealed Delete button
const FULL_SWIPE = 0.55;  // share of the row width that deletes without the button

type Props = {
  children: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  collapsing: boolean;
  onRequestDelete: () => void;
  onCollapsed: () => void;
  /** Any touch starting on the row (lets the screen tell row gestures from its own). */
  onTouchStart?: () => void;
  radius?: number;
};

export default function SwipeToDelete({
  children, open, onOpenChange, collapsing, onRequestDelete, onCollapsed, onTouchStart, radius = ui.radius.xl,
}: Props) {
  const tx     = useRef(new Animated.Value(0)).current;   // row offset (native driver)
  const height = useRef(new Animated.Value(0)).current;   // wrapper height while collapsing (JS driver)
  const width  = useRef(0);
  const widthV = useRef(new Animated.Value(0)).current;   // row width, for the action layer's slide
  const start  = useRef(0);
  const props  = useRef({ open, collapsing, onOpenChange, onRequestDelete });
  props.current = { open, collapsing, onOpenChange, onRequestDelete };

  const snap = (to: number) =>
    Animated.spring(tx, { toValue: to, useNativeDriver: true, bounciness: 0, speed: 18 }).start();

  // Closed from outside (another row opened, a scroll, a tap elsewhere).
  useEffect(() => {
    if (!open && !collapsing) snap(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Slide the row off and shrink the gap it leaves.
  useEffect(() => {
    if (!collapsing) return;
    Animated.timing(tx, { toValue: -Math.max(width.current, ACTION_W), duration: 140, useNativeDriver: true }).start();
    Animated.timing(height, { toValue: 0, duration: 200, useNativeDriver: false }).start(({ finished }) => {
      if (finished) onCollapsed();
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsing]);

  const pan = useRef(
    PanResponder.create({
      // Only a clearly horizontal drag: left to open, or right to close an open row.
      onMoveShouldSetPanResponderCapture: (_e, g) => claims(g),
      onMoveShouldSetPanResponder:        (_e, g) => claims(g),
      onPanResponderGrant: () => { start.current = props.current.open ? -ACTION_W : 0; },
      onPanResponderMove: (_e, g) => {
        tx.setValue(Math.min(0, Math.max(-width.current, start.current + g.dx)));
      },
      onPanResponderRelease: (_e, g) => {
        const x = start.current + g.dx;
        if (-x > width.current * FULL_SWIPE) {
          props.current.onRequestDelete();
        } else if (x < 0 && (-x > ACTION_W / 2 || g.vx < -0.5)) {
          snap(-ACTION_W);
          props.current.onOpenChange(true);
        } else {
          snap(0);
          props.current.onOpenChange(false);
        }
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: () => snap(props.current.open ? -ACTION_W : 0),
    }),
  ).current;
  function claims(g: { dx: number; dy: number }) {
    if (props.current.collapsing) return false;
    const horizontal = Math.abs(g.dx) > Math.abs(g.dy) * 1.5;
    return horizontal && (g.dx < -10 || (props.current.open && g.dx > 10));
  }

  const onLayout = (e: LayoutChangeEvent) => {
    width.current = e.nativeEvent.layout.width;
    widthV.setValue(e.nativeEvent.layout.width);
    if (!collapsing) height.setValue(e.nativeEvent.layout.height);
  };

  // The red layer sits just right of the row and slides in with it, so it's
  // never behind the row (rows are see-through Liquid Glass on iOS 26).
  const actionX = Animated.add(tx, widthV);

  return (
    <Animated.View
      onLayout={onLayout}
      onTouchStart={onTouchStart}
      style={[{ borderRadius: radius, overflow: 'hidden' }, collapsing && { height }]}
      accessibilityActions={[{ name: 'delete', label: 'Delete' }]}
      onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'delete') onRequestDelete(); }}
      {...pan.panHandlers}
    >
      <Animated.View style={[styles.action, { transform: [{ translateX: actionX }] }]}>
        <TouchableOpacity style={styles.actionBtn} onPress={onRequestDelete} accessibilityLabel="Delete session">
          <Text style={styles.actionText}>Delete</Text>
        </TouchableOpacity>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: tx }] }}>
        {children}
        {/* While open, a tap on the row closes it instead of reaching the row. */}
        {open && (
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => { snap(0); onOpenChange(false); }}
            accessibilityLabel="Close delete action"
          />
        )}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row', justifyContent: 'flex-start',
    backgroundColor: ui.color.danger.solid,
  },
  actionBtn:  { width: ACTION_W, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 14, fontWeight: '600', color: ui.color.onDark },
});
