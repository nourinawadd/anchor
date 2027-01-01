// The octopus at the bottom right of Study and AI Insights, with what it opens:
// the "How can I help?" sheet and the Focus Coach.
import React, { useRef, useState } from 'react';
import { Platform, Pressable } from 'react-native';
import type { NavProps } from '../App';
import { AssistantMark } from '../ui';
import { useResponsive } from '../utils/responsive';
import { hLight } from '../utils/haptics';
import AssistantChooserSheet, { type AssistantKind } from './AssistantChooserSheet';
import FocusCoachSheet from './FocusCoachSheet';

/** `onStudy`: this is the Study screen, so "Your courses" only closes the sheet. */
export default function AssistantButton({ nav, onStudy }: { nav: NavProps; onStudy?: boolean }) {
  const { sidePadding } = useResponsive();
  const [chooserOpen, setChooserOpen] = useState(false);
  const [coachOpen,   setCoachOpen]   = useState(false);

  // What was picked opens once the chooser has gone. Only the first tap counts.
  const picked = useRef<AssistantKind | null>(null);

  const openPicked = () => {
    const kind = picked.current;
    picked.current = null;
    if (kind === 'coach') setCoachOpen(true);
    else if (kind === 'assistant') nav.navigate('Assistant');
    else if (kind === 'subjects' && !onStudy) nav.navigate('Study');
  };
  const pick = (kind: AssistantKind) => {
    if (picked.current) return;
    hLight();
    picked.current = kind;
    setChooserOpen(false);
    if (Platform.OS !== 'ios') openPicked();   // only iOS says when a sheet has closed
  };

  return (
    <>
      <Pressable
        style={({ pressed }) => ({
          position: 'absolute', right: 14 + sidePadding, bottom: 104, width: 90, height: 90, opacity: pressed ? 0.8 : 1,
        })}
        onPress={() => { hLight(); picked.current = null; setChooserOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel="Ask the Anchor assistant"
      >
        <AssistantMark size={90} />
      </Pressable>

      <AssistantChooserSheet visible={chooserOpen} onClose={() => setChooserOpen(false)} onPick={pick} onDismiss={openPicked} />

      {/* The conversation stays while this screen is open; reopening continues it. */}
      <FocusCoachSheet visible={coachOpen} onClose={() => setCoachOpen(false)} token={nav.token} />
    </>
  );
}
