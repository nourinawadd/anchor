// The left header button: ‹ back when there's a screen to go back to in the
// navigation history, ☰ (opens the drawer) otherwise.
import React from 'react';
import { TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NavProps } from '../App';
import { ui } from '../constants/theme';

type Props = {
  nav: Pick<NavProps, 'canGoBack' | 'goBack' | 'openDrawer'>;
  style?: StyleProp<ViewStyle>;
  /** Icon size; the chevron is drawn 2 px smaller so both look the same weight. */
  size?: number;
  color?: string;
};

export default function HeaderLeft({ nav, style, size = 22, color = ui.color.ink }: Props) {
  const back = nav.canGoBack;
  return (
    <TouchableOpacity
      style={style}
      onPress={back ? nav.goBack : nav.openDrawer}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={back ? 'Back' : 'Open menu'}
    >
      <Ionicons name={back ? 'chevron-back' : 'menu'} size={back ? size - 2 : size} color={color} />
    </TouchableOpacity>
  );
}
