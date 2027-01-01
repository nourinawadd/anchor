// frontend/screens/OnboardingScreen.tsx
// First-launch intro, two pages of one screen. Page 1 is the brand (logo + name);
// page 2 is a short feature list. The sea at the bottom belongs to both and stays
// still while the pages move over it: the boat fades with page 1, the lighthouse
// with page 2.
import React, { useEffect, useRef, useState } from 'react';
import {
  View, Animated, ScrollView, Pressable,
  StyleSheet, useWindowDimensions, Easing,
  NativeSyntheticEvent, NativeScrollEvent,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import { hLight, hMedium, hSelection } from '../utils/haptics';
import { useResponsive } from '../utils/responsive';
import { Button, Card, GUTTER, Icon, Lighthouse, Picture, Txt, Water, useUI, type IconName } from '../ui';

// Seen-flag: shown once per install, before sign-up. (Reinstalling re-runs it.)
export const INTRO_ONBOARDING_KEY = 'onboarding.intro.seen';

const SEA = 238;                 // height of the water
const LIGHTHOUSE = 92;
const LIGHTHOUSE_BOTTOM = 214;
const LOGO = 210;
const LOGO_RATIO = 463 / 420;    // the file is a little taller than wide
// Under the logo on page 1: the gaps, the name and the tagline.
const BRAND_TEXT = 114;
// Kept free above the waves on page 1, for the boat.
const BOAT_ROOM = 66;

const FEATURES: { icon: IconName; label: string; sub: string }[] = [
  { icon: 'clock',  label: 'Timed focus sessions', sub: 'Countdown or Pomodoro, your call' },
  { icon: 'shield', label: 'Block distractions',   sub: 'Shield apps while you work' },
  { icon: 'nfc',    label: 'Tap to begin',         sub: 'Scan an NFC tag to prove you showed up' },
  { icon: 'chart',  label: 'See your progress',    sub: 'Streaks, focus score and AI insights' },
];

export default function OnboardingScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const insets = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  // Live window size (reacts to rotation) drives the paging width.
  const { width: W, height: H } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const scrollX   = useRef(new Animated.Value(0)).current;
  // The same position for the dots: a width can't run on the native driver.
  const dotX      = useRef(new Animated.Value(0)).current;
  const [page, setPage] = useState(0);
  // Where page 2's list ends. On a small phone it reaches the place of the
  // lighthouse, which is then left out.
  const [listEnd, setListEnd] = useState(0);

  // Page-1 entrance: logo + name rise and fade in.
  const intro = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(intro, { toValue: 1, duration: 750, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, []);

  const finish = async () => {
    hMedium();
    await AsyncStorage.setItem(INTRO_ONBOARDING_KEY, 'seen').catch(() => {});
    nav.replace('SignUp');
  };

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / W);
    if (i !== page) { setPage(i); hSelection(); }
  };

  const goNext = () => {
    if (page === 0) { hLight(); scrollRef.current?.scrollTo({ x: W, animated: true }); }
    else finish();
  };

  const fade = (from: number, to: number) =>
    scrollX.interpolate({ inputRange: [0, W], outputRange: [from, to], extrapolate: 'clamp' });
  // Cross-fade the two pages' content so they hand off rather than just slide.
  const page1Opacity = fade(1, 0.15);
  const page2Opacity = fade(0.15, 1);
  const introStyle = {
    opacity: intro,
    transform: [{ translateY: intro.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
  };

  const side     = GUTTER + sidePadding;
  const bottom   = Math.max(20, insets.bottom);
  const brandTop = insets.top + 79;
  // Full size on the board's phone; smaller when the boat would touch the tagline.
  const logoH    = Math.max(90, Math.min(LOGO * LOGO_RATIO, H - SEA - BOAT_ROOM - brandTop - BRAND_TEXT));
  const showLighthouse = listEnd > 0 && listEnd <= H - LIGHTHOUSE_BOTTOM - LIGHTHOUSE;

  return (
    <View style={styles.screen}>
      {/* ── The sea, behind both pages ─────────────────────────────────────── */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {showLighthouse && (
          <Animated.View style={[styles.lighthouse, { left: 34 + sidePadding, opacity: fade(0, 1) }]}>
            <Lighthouse size={LIGHTHOUSE} />
          </Animated.View>
        )}
        <Water tall={SEA} boat={0.78} size={92} boatOpacity={fade(1, 0)} style={styles.sea} />
      </View>

      {/* ── Pages ──────────────────────────────────────────────────────────── */}
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: true,
          listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => dotX.setValue(e.nativeEvent.contentOffset.x),
        })}
        onMomentumScrollEnd={onMomentumEnd}
      >
        {/* Page 1 — brand */}
        <Animated.View style={{ width: W, opacity: page1Opacity }}>
          <Animated.View style={[styles.brand, { paddingTop: brandTop, paddingHorizontal: side }, introStyle]}>
            <Picture name="logo" size={logoH / LOGO_RATIO} style={{ height: logoH }} label="Anchor logo" />
            <Txt t="title30" accessibilityRole="header" style={styles.name}>Anchor</Txt>
            <Txt t="body15" tone="muted" center style={styles.tagline}>Stay anchored to what matters.</Txt>
          </Animated.View>
        </Animated.View>

        {/* Page 2 — feature list. Scrolls when large text makes it too long. */}
        <Animated.View style={{ width: W, opacity: page2Opacity }}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            alwaysBounceVertical={false}
            contentContainerStyle={{ paddingBottom: bottom + 100 }}
          >
            <View
              style={{ paddingTop: insets.top + 81, paddingHorizontal: side }}
              onLayout={e => setListEnd(e.nativeEvent.layout.height)}
            >
              <Txt t="title30" accessibilityRole="header" style={styles.featuresTitle}>{'Everything you need\nto focus'}</Txt>
              <Card style={styles.features}>
                {FEATURES.map((f, i) => (
                  <View key={f.label} style={[styles.feature, i > 0 && { borderTopWidth: 1, borderTopColor: c.hair }]}>
                    <View style={styles.featureIcon}><Icon name={f.icon} size={20} weight={1.6} /></View>
                    <View style={styles.featureText}>
                      <Txt t="body16">{f.label}</Txt>
                      <Txt t="small13" tone="muted">{f.sub}</Txt>
                    </View>
                  </View>
                ))}
              </Card>
            </View>
          </ScrollView>
        </Animated.View>
      </Animated.ScrollView>

      {/* ── Skip ───────────────────────────────────────────────────────────── */}
      <Pressable
        onPress={finish}
        hitSlop={10}
        accessibilityRole="button"
        style={({ pressed }) => [styles.skip, { top: insets.top + 9, right: side }, pressed && styles.pressed]}
      >
        <Txt t="strong14" tone="link" style={styles.skipText}>Skip</Txt>
      </Pressable>

      {/* ── Footer: dots + button ──────────────────────────────────────────── */}
      <View style={[styles.footer, { left: side, right: side, bottom }]} pointerEvents="box-none">
        <View style={styles.dots} pointerEvents="none">
          {[0, 1].map(i => {
            const on = (yes: any, no: any) => dotX.interpolate({
              inputRange: [0, W], outputRange: i === 0 ? [yes, no] : [no, yes], extrapolate: 'clamp',
            });
            return (
              <Animated.View
                key={i}
                style={[styles.dot, { width: on(22, 8), borderColor: c.ink, backgroundColor: on(c.ink, c.solid) }]}
              />
            );
          })}
        </View>
        <Button label={page === 0 ? 'Next' : 'Get started'} onPress={goNext} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen:     { flex: 1 },
  sea:        { position: 'absolute', left: 0, bottom: 0 },
  lighthouse: { position: 'absolute', bottom: LIGHTHOUSE_BOTTOM, width: LIGHTHOUSE, height: LIGHTHOUSE },

  // Page 1
  brand:   { alignItems: 'center' },
  name:    { fontSize: 50, lineHeight: 57, letterSpacing: -1.5, marginTop: 32 },
  tagline: { lineHeight: 21, marginTop: 4 },

  // Page 2
  featuresTitle: { lineHeight: 37 },
  features:      { marginTop: 24 },
  feature:       { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingVertical: 8, paddingHorizontal: 16 },
  featureIcon:   { width: 24, alignItems: 'center' },
  featureText:   { flex: 1 },

  skip:     { position: 'absolute', height: 44, justifyContent: 'center' },
  skipText: { textDecorationLine: 'underline' },
  pressed:  { opacity: 0.8 },

  // Footer
  footer: { position: 'absolute', gap: 24 },
  dots:   { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot:    { height: 8, borderRadius: 4, borderWidth: 1 },
});
