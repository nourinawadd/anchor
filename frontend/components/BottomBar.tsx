// The buttons pinned under a screen's content.
import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GUTTER } from '../ui';
import { useResponsive } from '../utils/responsive';

/**
 * `low`: 20 above the bottom edge, for a bar that ends with a plain text button.
 * `pill`: the SessionPill shows, so the buttons sit above it.
 */
export default function BottomBar({ children, low, pill }: { children: React.ReactNode; low?: boolean; pill?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  return (
    <View style={{ paddingTop: 12, paddingHorizontal: GUTTER + sidePadding, paddingBottom: pill ? bottom + 68 : low ? 20 : Math.max(20, bottom), gap: 10 }}>
      {children}
    </View>
  );
}
