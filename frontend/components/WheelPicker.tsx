// frontend/components/WheelPicker.tsx
// An iOS Clock-style scroll wheel. Built on a snapping Animated.ScrollView so
// the size and colour of the rows are interpolated continuously against the
// scroll offset and driven on the native thread — no per-frame re-renders, no
// native module, so it runs in the existing dev client.
//
// Three rows show: the chosen one in the middle (on the band its parent draws)
// and its neighbours, smaller and muted. The unit label ("hours" / "min") is
// pinned beside the chosen number, exactly like the Clock timer. Used for the
// session duration in New Session's Time sheet, and without a unit for the hours
// of the notifications (HourSheet).
import React, { useRef, useEffect, useState } from 'react';
import {
  View, Animated, ScrollView, StyleSheet, useWindowDimensions,
  NativeSyntheticEvent, NativeScrollEvent,
} from 'react-native';
import { Txt, type as text, useUI } from '../ui';
import { hSelection } from '../utils/haptics';
import { holdTouch } from './useSheetDrag';

const HEIGHT      = 34 + 44 + 34;                   // the chosen row is 44, its neighbours 34
const ITEM_HEIGHT = 39;                             // between the middles of two rows
const PAD         = (HEIGHT - ITEM_HEIGHT) / 2;
const SMALL       = 17 / 26;                        // a neighbour's number next to the chosen one
const DIGIT       = 17;                             // the widest digit at 26 pt
const UNIT_GAP    = 6;

type Props = {
  values:        number[];
  selectedValue: number;
  onChange:      (value: number) => void;
  unit?:         string;        // pinned label, e.g. 'min'
  labelOf?:      (value: number) => string;   // what a row says, e.g. '9 AM'; the number itself without it
  // Fired when the wheel is grabbed / released so the parent can freeze its own
  // scroll — otherwise a vertical drag here also drags the page behind it.
  onInteractionStart?: () => void;
  onInteractionEnd?:   () => void;
};

export default function WheelPicker({
  values, selectedValue, onChange, unit, labelOf = String, onInteractionStart, onInteractionEnd,
}: Props) {
  const c = useUI();
  // The numbers grow with the phone's text size, up to 1.3× (Txt).
  const grow = Math.min(1.3, useWindowDimensions().fontScale);
  const numberWidth = Math.max(...values.map(v => labelOf(v).length)) * DIGIT * grow;
  // Number and unit are centred together, so the chosen number sits this much
  // left of the middle; its neighbours are in the middle.
  const [unitWidth, setUnitWidth] = useState(0);
  const chosenX = unit ? -(unitWidth + UNIT_GAP) / 2 : 0;
  const align = !unit && styles.middle;
  const scrollRef = useRef<ScrollView>(null);
  const scrollY   = useRef(new Animated.Value(0)).current;
  const lastIndex = useRef(Math.max(0, values.indexOf(selectedValue)));
  const tickIndex = useRef(lastIndex.current);   // drives the per-row haptic detent

  // Position to the initial value once, without animation.
  useEffect(() => {
    const i = values.indexOf(selectedValue);
    if (i >= 0) {
      const id = setTimeout(() => scrollRef.current?.scrollTo({ y: i * ITEM_HEIGHT, animated: false }), 0);
      return () => clearTimeout(id);
    }
    // mount only — the wheel owns its position afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clampIndex = (i: number) => Math.min(values.length - 1, Math.max(0, i));

  // Fires a light "tick" every time the centered row changes mid-scroll, so the
  // wheel feels like a physical detent (the iOS Clock picker behaviour).
  const onScrollTick = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = clampIndex(Math.round(e.nativeEvent.contentOffset.y / ITEM_HEIGHT));
    if (i !== tickIndex.current) {
      tickIndex.current = i;
      hSelection();
    }
  };

  const commit = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = clampIndex(Math.round(e.nativeEvent.contentOffset.y / ITEM_HEIGHT));
    if (i !== lastIndex.current) {
      lastIndex.current = i;
      onChange(values[i]);
    }
  };

  return (
    <View style={styles.wheel}>
      <Animated.ScrollView
        ref={scrollRef}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        disableIntervalMomentum
        bounces={false}
        nestedScrollEnabled
        directionalLockEnabled
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true, listener: onScrollTick },
        )}
        // Freeze the page while the finger owns the wheel; release on lift so the
        // snap momentum can still settle and commit the final value.
        onTouchStart={onInteractionStart}
        onTouchEnd={onInteractionEnd}
        onTouchCancel={onInteractionEnd}
        onMomentumScrollEnd={commit}
        onScrollEndDrag={commit}
      >
        <View style={styles.rows} {...holdTouch}>
          {values.map((v, i) => {
            const center     = i * ITEM_HEIGHT;
            const inputRange = [center - ITEM_HEIGHT, center, center + ITEM_HEIGHT];
            const at = (side: number, chosen: number) => scrollY.interpolate({
              inputRange, outputRange: [side, chosen, side], extrapolate: 'clamp',
            });
            return (
              <Animated.View
                key={v}
                style={[styles.item, { width: numberWidth, transform: [{ translateX: at(0, chosenX) }, { scale: at(SMALL, 1) }] }]}
              >
                <Txt style={[styles.num, align]} tone="muted" numberOfLines={1}>{labelOf(v)}</Txt>
                <Animated.Text
                  style={[styles.num, align, styles.chosen, { color: c.ink, opacity: at(0, 1) }]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                >
                  {labelOf(v)}
                </Animated.Text>
              </Animated.View>
            );
          })}
        </View>
      </Animated.ScrollView>

      {/* Pinned unit label, on the baseline of the chosen number. */}
      {!!unit && <View pointerEvents="none" style={styles.unit}>
        <View style={styles.unitRow}>
          <Txt style={[styles.num, styles.hidden, { width: numberWidth }]} accessibilityElementsHidden importantForAccessibility="no">0</Txt>
          <Txt t="small13" onLayout={e => setUnitWidth(e.nativeEvent.layout.width)}>{unit}</Txt>
        </View>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  wheel:   { flex: 1, height: HEIGHT },
  scroll:  { flex: 1 },
  rows:    { paddingVertical: PAD },
  item:    { height: ITEM_HEIGHT, alignSelf: 'center', justifyContent: 'center' },
  num:     { ...text.title26, letterSpacing: 0, textAlign: 'right' },
  middle:  { textAlign: 'center' },
  chosen:  { position: 'absolute', left: 0, right: 0 },
  unit:    { ...StyleSheet.absoluteFillObject, justifyContent: 'center' },
  unitRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'baseline', gap: UNIT_GAP },
  hidden:  { opacity: 0 },
});
