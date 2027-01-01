import React from 'react';
import { Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';
import { type as styles, type TypeName } from '../theme';
import { useUI } from '../ThemeProvider';

type Tone = 'ink' | 'muted' | 'link' | 'danger' | 'onPrimary' | 'onDark';
type Props = TextProps & { t?: TypeName; tone?: Tone; center?: boolean; style?: StyleProp<TextStyle> };

/** All text. `t` is a style from ui/theme.ts. Grows with the phone's text size, up to 1.3×. */
export function Txt({ t = 'body15', tone = 'ink', center, style, ...rest }: Props) {
  const c = useUI();
  return <Text maxFontSizeMultiplier={1.3} {...rest} style={[styles[t], { color: c[tone] }, center && { textAlign: 'center' }, style]} />;
}
