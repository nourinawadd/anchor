import React from 'react';
import { StyleProp, ViewStyle, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { radii, ui } from '../constants/theme';
import { glassTint } from './Glass';

type Props = {
  children: React.ReactNode;
  /** Use the dark (Twilight Indigo) surface instead of white */
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  /** Solid surface instead of frosted glass (the "AI Insights + Study" design). */
  flat?: boolean;
};

// Liquid Glass tints from the app palette, the same as every other glass
// surface (components/Glass): light cards are tinted with the card white,
// dark cards with the dark-card ink.
const GLASS_TINT_LIGHT = glassTint(ui.color.surface);
const GLASS_TINT_DARK  = glassTint(ui.color.inkStrong);

export default function Card({ children, dark = false, style, padding = 16, flat = false }: Props) {
  // iOS 26+: every card is tinted Liquid Glass — the solid "flat" ones too
  // (they keep their 16-pt radius). Never drop opacity below 1 on the
  // GlassView itself: that breaks the effect.
  if (isGlassEffectAPIAvailable()) {
    return (
      <GlassView
        glassEffectStyle="regular"
        tintColor={dark ? GLASS_TINT_DARK : GLASS_TINT_LIGHT}
        style={[
          styles.base,
          styles.rim,
          dark && styles.rimDark,
          { padding },
          flat && { borderRadius: ui.radius.xl },
          style,
        ]}
      >
        {children}
      </GlassView>
    );
  }

  // Older iOS / Android: a solid card for "flat", frosted blur otherwise.
  if (flat) {
    return (
      <View
        style={[
          styles.base,
          { backgroundColor: dark ? ui.color.inkStrong : ui.color.surface, padding, borderRadius: ui.radius.xl },
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  // Hairline frosted rim that reads on both light and dark glass.
  const border: ViewStyle = {
    borderWidth: 1,
    borderColor: dark ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.7)',
  };

  // Blur with a translucent fill behind it.
  return (
    <BlurView
      intensity={40}
      tint={dark ? 'dark' : 'light'}
      experimentalBlurMethod="dimezisBlurView"
      style={[
        styles.base,
        border,
        { backgroundColor: dark ? 'rgba(49,56,82,0.84)' : 'rgba(255,255,255,0.5)', padding },
        style,
      ]}
    >
      {children}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  // Hairline light rim on the glass edge.
  rim:     { borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)' },
  rimDark: { borderColor: 'rgba(255,255,255,0.28)' },
});
