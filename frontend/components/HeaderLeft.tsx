// The left header button: ‹ back when there's a screen to go back to in the
// navigation history, otherwise an empty space of the same size, so the rest of
// the header stays in its place.
import React from 'react';
import { TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NavProps } from '../App';
import { ui } from '../constants/theme';

type Props = {
  nav: Pick<NavProps, 'canGoBack' | 'goBack'>;
  style?: StyleProp<ViewStyle>;
  size?: number;
  color?: string;
};

export default function HeaderLeft({ nav, style, size = 22, color = ui.color.ink }: Props) {
  if (!nav.canGoBack) return <View style={style} />;
  return (
    <TouchableOpacity
      style={style}
      onPress={nav.goBack}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Back"
    >
      <Ionicons name="chevron-back" size={size - 2} color={color} />
    </TouchableOpacity>
  );
}
