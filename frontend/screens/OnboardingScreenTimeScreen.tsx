// frontend/screens/OnboardingScreenTimeScreen.tsx
// Permission-priming step, shown once per device after sign-in (iOS only,
// while Screen Time authorization is still notDetermined): explains WHY
// Anchor wants the access *before* triggering Apple's Family Controls dialog,
// which is intimidating without context. Designed as a standalone onboarding
// step so it can slot into the future post-install onboarding carousel.
import React, { useState } from 'react';
import { NavProps } from '../App';
import { requestAuthorization } from 'anchor-screen-time';
import {
  SCREEN_TIME_ONBOARDING_KEY,
  markOnboardingSeen,
  nextOnboardingStep,
} from '../utils/onboarding';
import PermissionPage from '../components/auth/PermissionPage';
import { Lighthouse, type Star } from '../ui';

// Set on grant, deny, or skip — the screen appears at most once per device.
// (Reinstalling the app clears it, matching a fresh onboarding run.)
export { SCREEN_TIME_ONBOARDING_KEY };

const STARS: Star[] = [
  [279, 83, 3], [32, 88, 2], [83, 16, 1], [149, 38, 1], [334, 12, 2],
  [16, 34, 1], [324, 143, 3], [228, 28, 2], [55, 138, 1], [325, 94, 1],
  [21, 123, 3], [264, 129, 1], [81, 53, 1], [55, 76, 2], [326, 50, 1],
];

export default function OnboardingScreenTimeScreen({ nav }: { nav: NavProps }) {
  const [busy,   setBusy]   = useState(false);
  const [denied, setDenied] = useState(false);

  const markSeen = () => markOnboardingSeen(SCREEN_TIME_ONBOARDING_KEY);

  const finish = async () => {
    await markSeen();
    const next = await nextOnboardingStep('OnboardingScreenTime');
    nav.replace(next ?? 'Dashboard');
  };

  const handleEnable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const status = await requestAuthorization();
      if (status === 'approved') {
        await finish();
        return;
      }
      // Denied (or iCloud not signed in). Denial is sticky at the OS level —
      // re-asking won't re-prompt — so show the Settings hint and let them
      // continue; CreateSession remains the late-grant fallback.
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
      sticker={size => <Lighthouse size={size} />}
      title={'Block distractions\nautomatically'}
      body="During focus sessions, Anchor shields the apps you choose. Opening them shows a block screen until your session ends."
      detail="iOS will ask you to allow Screen Time access. The message mentions “Family Controls”, which is Apple’s name for it."
      deniedNote="No problem — you can enable it anytime in iOS Settings, or when you set up app blocking in your first session."
      denied={denied}
      busy={busy}
      action="Enable app blocking"
      onAction={handleEnable}
      onFinish={finish}
    />
  );
}
