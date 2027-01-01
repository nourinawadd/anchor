// Small pieces the moving stickers are built from.
import React from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg from 'react-native-svg';
import { pictures, type PictureName } from '../pictures';
import { useUI } from '../ThemeProvider';

export type StickerProps = {
  size: number;
  style?: StyleProp<ViewStyle>;
  /** Say what it is only when the words next to it don't. Otherwise it is hidden from VoiceOver. */
  label?: string;
};

/** The square a sticker is drawn in. */
export function Frame({ size, style, label, children }: StickerProps & { children: React.ReactNode }) {
  return (
    <View
      style={[{ width: size, height: size }, style]}
      pointerEvents="none"
      accessible={!!label}
      accessibilityRole={label ? 'image' : undefined}
      accessibilityLabel={label}
      accessibilityElementsHidden={!label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
    >
      {children}
    </View>
  );
}

/** A still sticker. */
export function Picture({ name, size, style, label }: StickerProps & { name: PictureName }) {
  const c = useUI();
  const p = pictures[name];
  return (
    <Image
      source={c.night ? p.night : p.day}
      style={[{ width: size, height: size }, style as any]}
      resizeMode="contain"
      fadeDuration={0}
      accessible={!!label}
      accessibilityLabel={label}
      accessibilityElementsHidden={!label}
    />
  );
}

/** The box SVG parts share with the sticker's picture: "-3 -2 130 130" or "-3 -2 106 106". */
export type Box = { x: number; y: number; w: number };
export const OCTO: Box = { x: -3, y: -2, w: 130 };
export const THING: Box = { x: -3, y: -2, w: 106 };

/** Full-size SVG layer over the picture. */
export function Draw({ box, children }: { box: Box; children: React.ReactNode }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox={`${box.x} ${box.y} ${box.w} ${box.w}`} fill="none">
      {children}
    </Svg>
  );
}

/** A point of the SVG as a transform origin of the full-size layer. */
export const originAt = (box: Box, x: number, y: number): [`${number}%`, `${number}%`, number] =>
  [`${((x - box.x) / box.w) * 100}%`, `${((y - box.y) / box.w) * 100}%`, 0];

export const Layer = Animated.View;
export const fill = StyleSheet.absoluteFill;
