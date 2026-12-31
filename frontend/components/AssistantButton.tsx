// The octopus at the bottom right of Study and AI Insights, with what it opens:
// the "How can I help?" sheet and the Focus Coach.
import React, { useState } from 'react';
import { Pressable } from 'react-native';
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

  // iOS can't present a sheet while another is still closing, so the next one
  // opens once the chooser has gone.
  const pick = (kind: AssistantKind) => {
    setChooserOpen(false);
    if (kind === 'coach') setTimeout(() => setCoachOpen(true), 350);
    else if (kind === 'assistant') nav.navigate('Assistant');
    else if (!onStudy) nav.navigate('Study');
  };

  return (
    <>
      <Pressable
        style={({ pressed }) => ({
          position: 'absolute', right: 14 + sidePadding, bottom: 104, width: 90, height: 90, opacity: pressed ? 0.8 : 1,
        })}
        onPress={() => { hLight(); setChooserOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel="Ask the Anchor assistant"
      >
        <AssistantMark size={90} />
      </Pressable>

      <AssistantChooserSheet visible={chooserOpen} onClose={() => setChooserOpen(false)} onPick={pick} />

      {/* The conversation stays while this screen is open; reopening continues it. */}
      <FocusCoachSheet visible={coachOpen} onClose={() => setCoachOpen(false)} token={nav.token} />
    </>
  );
}
