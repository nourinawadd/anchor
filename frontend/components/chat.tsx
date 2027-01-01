// What the three chats share: a course chat, the Focus Coach and Ask anything.
import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Bubble, Icon, Note, SmallButton, Tag, Txt, TypingDots, useUI, type BadgeColor, type IconName } from '../ui';

/** Whether the keyboard is up. Over it, the input needs no room for the home indicator or the session pill. */
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setUp(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setUp(false)),
    ];
    return () => subs.forEach(x => x.remove());
  }, []);
  return up;
}

/** Three dots while the answer is on its way. */
export function Waiting() {
  return (
    <View style={st.waiting} accessible accessibilityLabel="Waiting for the answer">
      <Bubble><TypingDots /></Bubble>
    </View>
  );
}

/** Something went wrong: why, and what to do about it. */
export function ChatNotice({ text, buttons }: { text: string; buttons: { icon: IconName; label: string; onPress: () => void }[] }) {
  return (
    <Note icon="alert" tone="coral">
      <View style={st.notice}>
        <Txt t="body14">{text}</Txt>
        {buttons.map(b => <SmallButton key={b.label} {...b} />)}
      </View>
    </Note>
  );
}

/** A part of an answer, with where it comes from above it. */
export function Labelled({ label, color, children }: { label?: string; color?: BadgeColor; children: React.ReactNode }) {
  return (
    <View style={st.labelled}>
      {!!label && <View style={st.tag}><Tag label={label} color={color} /></View>}
      {typeof children === 'string' ? <Txt style={st.text}>{children}</Txt> : children}
    </View>
  );
}

/** Thumbs up and down under an answer. */
export function RateButtons({ value, onRate }: { value: 'up' | 'down' | null | undefined; onRate: (r: 'up' | 'down') => void }) {
  const c = useUI();
  return (
    <View style={st.rate}>
      {(['up', 'down'] as const).map(r => {
        const on = value === r;
        return (
          <Pressable
            key={r}
            style={({ pressed }) => [st.rateTarget, pressed && { opacity: 0.7 }]}
            onPress={() => onRate(r)}
            accessibilityRole="button"
            accessibilityLabel={r === 'up' ? 'Helpful' : 'Not helpful'}
            accessibilityState={{ selected: on }}
          >
            <View style={[st.rateCircle, on && { backgroundColor: c.water }]}>
              <Icon name={r === 'up' ? 'thumbUp' : 'thumbDown'} size={16} color={on ? c.ink : c.muted} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  waiting:  { alignSelf: 'flex-start' },
  notice:   { gap: 10, alignItems: 'flex-start' },
  labelled: { gap: 6 },
  tag:      { flexDirection: 'row' },
  text:     { lineHeight: 21 },

  // The 44 pt targets reach into the space around them.
  rate:       { flexDirection: 'row', marginTop: -2, marginBottom: -10, marginLeft: -4 },
  rateTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  rateCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
