import React from 'react';
import { View, StyleSheet } from 'react-native';
import { ui } from '../constants/theme';

/**
 * Fixed decorative layer behind the app's screens, so the Liquid Glass cards
 * have colour to tint and refract. Rendered once by App.tsx under every
 * in-app screen (their own backgrounds are transparent). Non-interactive and
 * non-scrolling: content scrolls over it. Uses only palette colours: the
 * screen ground with soft planner-blue, ink and accent-yellow shapes.
 */
export default function GlassBackdrop() {
  return (
    <View style={styles.root} pointerEvents="none">
      <View style={styles.blueTop} />
      <View style={styles.accentLeft} />
      <View style={styles.inkRing} />
      <View style={styles.blueBottom} />
      <View style={styles.planBg} />
    </View>
  );
}

const C = ui.color;

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: C.ground,
    overflow: 'hidden',
  },
  // Planner blue, upper-right.
  blueTop: {
    position: 'absolute', top: 40, right: -70,
    width: 220, height: 220, borderRadius: 110,
    backgroundColor: C.plan.mark, opacity: 0.18,
  },
  // Accent yellow, left-middle.
  accentLeft: {
    position: 'absolute', top: '30%', left: -120,
    width: 250, height: 250, borderRadius: 125,
    backgroundColor: C.accent, opacity: 0.22,
  },
  // Ink ring, right-middle.
  inkRing: {
    position: 'absolute', top: '52%', right: -70,
    width: 180, height: 180, borderRadius: 90,
    borderWidth: 18, borderColor: C.inkStrong, opacity: 0.1,
  },
  // Planner blue, bottom-left.
  blueBottom: {
    position: 'absolute', bottom: -90, left: -40,
    width: 240, height: 240, borderRadius: 120,
    backgroundColor: C.plan.mark, opacity: 0.14,
  },
  // Soft planner-blue wash, bottom-right.
  planBg: {
    position: 'absolute', bottom: 80, right: -30,
    width: 160, height: 160, borderRadius: 80,
    backgroundColor: C.plan.border, opacity: 0.25,
  },
});
