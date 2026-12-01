// One Liquid Glass system for the whole app (iOS 26+).
//
// Every surface keeps the palette colour it already has (backgroundColor in
// its style); on iOS 26 that colour becomes the tint of a Liquid Glass layer
// drawn behind the content instead of a solid fill:
//   white card / row      → white glass        (ui.color.surface)
//   dark button / card    → ink glass          (ui.color.inkStrong)
//   deadline row          → warm yellow glass  (ui.color.due.bg)
//   planner chip / row    → blue glass         (ui.color.plan.bg)
// The glass is an absolutely-positioned layer, so layout, padding, borders
// and children are exactly as before. On older iOS / Android nothing changes:
// the solid fill is drawn as today.
//
//   <Glass style={...}>          a View
//   <GlassButton style={...}>    a TouchableOpacity (same props)
//   <GlassFill color radius />   just the layer, for containers that can't be
//                                swapped (Animated / KeyboardAvoiding views)
import React from 'react';
import {
  View, Pressable, TouchableOpacity, StyleSheet,
  type ViewProps, type ViewStyle, type StyleProp, type TouchableOpacityProps,
} from 'react-native';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';

let available: boolean | null = null;
/** True on iOS 26+ (real Liquid Glass). */
export function glassAvailable(): boolean {
  if (available === null) {
    try { available = isGlassEffectAPIAvailable(); } catch { available = false; }
  }
  return available;
}

// ── Tints ─────────────────────────────────────────────────────────────────────
function parseColor(c: string): [number, number, number, number] | null {
  const hex = c.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map(x => x + x).join('') : hex[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const rgb = c.trim().match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const [r, g, b, a = '1'] = rgb[1].split(',').map(x => x.trim());
    return [Number(r), Number(g), Number(b), Number(a)];
  }
  return null;
}

/**
 * The glass tint for a palette colour: the colour itself, made translucent.
 * Light colours stay more see-through, dark ones more opaque, so text on them
 * keeps its contrast. `alpha` overrides; `dim` (0–1) fades a disabled control.
 */
export function glassTint(color: unknown, { alpha, dim = 1 }: { alpha?: number; dim?: number } = {}): string | undefined {
  if (typeof color !== 'string' || color === 'transparent') return undefined;
  const rgba = parseColor(color);
  if (!rgba || rgba[3] === 0) return undefined;
  const [r, g, b] = rgba;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const base = alpha ?? (lum > 0.9 ? 0.55 : lum > 0.6 ? 0.68 : 0.84);
  return `rgba(${r},${g},${b},${(base * dim).toFixed(3)})`;
}

const RADIUS_KEYS = [
  'borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius',
  'borderBottomLeftRadius', 'borderBottomRightRadius',
] as const;

/** Splits a style into the glass tint and the style to keep (no fill, no opacity). */
function split(style: StyleProp<ViewStyle>) {
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const { backgroundColor, opacity, ...rest } = flat;
  const dim = typeof opacity === 'number' ? opacity : 1;
  const radii: ViewStyle = {};
  for (const k of RADIUS_KEYS) if (flat[k] !== undefined) (radii as any)[k] = flat[k];
  return { tint: glassTint(backgroundColor, { dim }), rest, radii };
}

// ── Components ────────────────────────────────────────────────────────────────

/** Just the glass layer: absolutely fills its parent, behind the content. */
export function GlassFill({ color, alpha, radius }: { color: string; alpha?: number; radius?: ViewStyle }) {
  if (!glassAvailable()) return null;
  return (
    <GlassView
      pointerEvents="none"
      glassEffectStyle="regular"
      tintColor={glassTint(color, { alpha })}
      style={[StyleSheet.absoluteFill, styles.clip, radius]}
    />
  );
}

/** A View whose palette fill becomes tinted glass on iOS 26. */
export function Glass({ style, children, ...rest }: ViewProps & { style?: StyleProp<ViewStyle> }) {
  if (!glassAvailable()) return <View style={style} {...rest}>{children}</View>;
  const { tint, rest: kept, radii } = split(style);
  return (
    <View style={kept} {...rest}>
      {tint && (
        <GlassView
          pointerEvents="none"
          glassEffectStyle="regular"
          tintColor={tint}
          style={[StyleSheet.absoluteFill, styles.clip, radii]}
        />
      )}
      {children}
    </View>
  );
}

/**
 * A TouchableOpacity whose palette fill becomes tinted glass on iOS 26, with a
 * light press-in scale instead of the opacity flash (opacity breaks glass).
 */
export function GlassButton({ style, children, activeOpacity, ...rest }: TouchableOpacityProps & { children?: React.ReactNode }) {
  if (!glassAvailable()) {
    return <TouchableOpacity style={style} activeOpacity={activeOpacity} {...rest}>{children}</TouchableOpacity>;
  }
  const { tint, rest: kept, radii } = split(style);
  return (
    <Pressable
      {...(rest as any)}
      style={({ pressed }) => [kept, pressed && !rest.disabled && styles.pressed]}
    >
      {tint && (
        <GlassView
          pointerEvents="none"
          glassEffectStyle="regular"
          tintColor={tint}
          style={[StyleSheet.absoluteFill, styles.clip, radii]}
        />
      )}
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  clip:    { overflow: 'hidden' },
  pressed: { transform: [{ scale: 0.97 }] },
});
