// frontend/screens/OnboardingCalendarScreen.tsx
// Permission-priming step, shown once per device after sign-in (iOS only):
// explains WHY Anchor wants Calendar access *before* triggering iOS's system
// permission dialog, which is easier to grant with context. Mirrors
// OnboardingScreenTimeScreen so the onboarding steps feel like one flow.
import React, { useState } from 'react';
import { NavProps } from '../App';
import { requestCalendarPermission, setCalendarSyncEnabled } from '../utils/calendar';
import {
  CALENDAR_ONBOARDING_KEY,
  markOnboardingSeen,
  nextOnboardingStep,
} from '../utils/onboarding';
import PermissionPage from '../components/auth/PermissionPage';
import { Compass, type Star } from '../ui';

export { CALENDAR_ONBOARDING_KEY };

const STARS: Star[] = [
  [281, 100, 3], [49, 68, 2], [167, 41, 1], [235, 14, 1], [324, 11, 2],
  [32, 19, 1], [80, 138, 1], [283, 50, 3], [102, 22, 1], [15, 97, 1],
  [22, 133, 2], [47, 104, 3], [276, 130, 1], [332, 110, 2], [308, 73, 1],
];

export default function OnboardingCalendarScreen({ nav }: { nav: NavProps }) {
  const [busy,   setBusy]   = useState(false);
  const [denied, setDenied] = useState(false);

  const markSeen = () => markOnboardingSeen(CALENDAR_ONBOARDING_KEY);

  const finish = async () => {
    await markSeen();
    const next = await nextOnboardingStep('OnboardingCalendar');
    nav.replace(next ?? 'Dashboard');
  };

  const handleEnable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const granted = await requestCalendarPermission();
      if (granted) {
        await setCalendarSyncEnabled(true);
        await finish();
        return;
      }
      // Denied. The OS won't re-prompt, so show the Settings hint and let them
      // continue; calendar sync stays off and can be enabled later in Settings.
      await markSeen();
      setDenied(true);
    } catch {
      await markSeen();
      setDenied(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PermissionPage
      stars={STARS}
      sticker={size => <Compass size={size} />}
      title={'Plan around\nyour day'}
      body="Anchor shows your day’s events on the dashboard and adds each completed session to an “Anchor” calendar."
      detail="iOS will ask you to allow Calendar access. Anchor only reads today’s events and writes its own sessions."
      deniedNote="No problem — you can turn calendar sync on anytime from Settings."
      denied={denied}
      busy={busy}
      action="Connect calendar"
      onAction={handleEnable}
      onFinish={finish}
    />
  );
}
