// A milestone's round picture, or the padlock until it is earned.
import React from 'react';
import { Image } from 'react-native';
import { badgeLocked, badges } from '../pictures';
import { useUI } from '../ThemeProvider';

/** `id` is the milestone's key. One this version has no picture for shows the padlock, also when earned. */
export function Badge({ id, earned, size }: { id: string; earned: boolean; size: number }) {
  const c = useUI();
  const p = (earned && badges[id]) || badgeLocked;
  return <Image source={c.night ? p.night : p.day} style={{ width: size, height: size }} resizeMode="contain" fadeDuration={0} accessible={false} accessibilityElementsHidden />;
}
