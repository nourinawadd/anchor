// The summary of a session: complete, or ended with a strike. A session that
// finished by itself arrives under the wave (ActiveSessionScreen).
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import StrikeLockCard from '../components/StrikeLockCard';
import BlockedAppRows, { canListApps } from '../components/BlockedAppRows';
import RecallPrompt, { type RecallStep } from '../components/recall/RecallPrompt';
import {
  Badge, Button, Card, GUTTER, Lantern, Note, OctoHappy, OctoWorried, Section, Shield, Stats, Txt, useUI,
} from '../ui';
import { readStrikeAppsParam, readTemptationsParam, temptationLine } from '../utils/temptations';
import { useResponsive } from '../utils/responsive';
import { blockedAttemptsSupported } from '../utils/blocked';
import { streakText, extendedLine, type StreakUnit } from '../utils/streak';
import { milestoneLines } from '../utils/milestones';
import { formatMinutes } from '../utils/sessionSetup';
import { strikeMessage, modeLabel, parseFocusMode, shieldsApps, type StrikeReason } from '../utils/focusMode';

const NOT_COUNTED = 'This session doesn’t count toward your streak.';

export default function SessionCompleteScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top, bottom } = useSafeAreaInsets();
  const side = GUTTER + useResponsive().sidePadding;
  // ── Derive all values from session params ────────────────────────────────────
  const actualMins   = parseInt(nav.params.actualMinutes ?? nav.params.duration ?? '45');
  const focusScore   = nav.params.focusScore ?? '—';
  const attempts     = nav.params.blockedAttempts ?? '0';
  // The streak from the /end reply, in days or weeks. '' when /end didn't
  // answer (offline): show the last streak the server sent, with no
  // "extended" line. The app never counts the streak itself.
  const serverStreak = parseInt(nav.params.streak ?? '', 10);
  const answered     = Number.isFinite(serverStreak);
  const streak       = answered ? serverStreak : nav.streak?.current ?? null;
  const streakUnit: StreakUnit = answered
    ? (nav.params.streakUnit === 'weeks' ? 'weeks' : 'days')
    : nav.streak?.unit ?? 'days';
  const extended     = answered && nav.params.streakExtended === '1';
  const whileClosed  = nav.params.finishedWhileClosed === '1';
  // Strict or Hard strike (decided by the server): score 0, no streak.
  const isStrike     = nav.params.strike === '1';
  const strikeReason = (nav.params.strikeReason || null) as StrikeReason | null;
  // Focus mode ('' / missing = a session from before Focus Modes: no label).
  const focusMode    = parseFocusMode(nav.params.focusMode);
  // Custom Breaks: only sessions that took at least one break show break stats.
  const breaksTaken  = parseInt(nav.params.breaksTaken  ?? '0') || 0;
  const breakMins    = parseInt(nav.params.breakMinutes ?? '0') || 0;
  // One quiet line per milestone this session newly earned (from the /end
  // reply; none when it didn't answer). No popup.
  const milestones   = milestoneLines(nav.params.milestonesEarned);
  // Temptations Resisted: completed sessions that blocked apps (null otherwise).
  const resisted     = readTemptationsParam(nav.params.temptations);

  // A Hard strike: what the attempts were on. Shown, never added to the total.
  const strikeApps   = isStrike ? readStrikeAppsParam(nav.params.strikeApps) : [];

  // Completed Study session: one optional note, made into a Recall Card.
  const recallId = nav.params.recallSessionId;
  const [recallStep, setRecallStep] = useState<RecallStep>('note');
  const step = recallId ? recallStep : null;
  // Choosing the question is the only thing to do then, so the bar steps aside.
  const choosing = step === 'question' || step === 'edit';

  const stats = [
    { value: formatMinutes(actualMins), label: isStrike ? 'Duration' : 'Focus time' },
    { value: focusScore, label: 'Focus score' },
    // Hidden (not 0) until blocked attempts can actually be counted, and in
    // modes that block nothing (Easy, Strict). The temptations line replaces it.
    ...(!resisted && blockedAttemptsSupported() && shieldsApps(focusMode) ? [{ value: attempts, label: 'Blocked attempts' }] : []),
  ];
  const breakStats = breaksTaken > 0
    ? [{ value: String(breaksTaken), label: 'Breaks taken' }, { value: formatMinutes(breakMins), label: 'Break time' }]
    : undefined;

  const streakLine = isStrike ? (streak === null ? NOT_COUNTED : `${streakText(streak, streakUnit)}. ${NOT_COUNTED}`)
    : streak === null ? null
    : extended ? extendedLine(streak, streakUnit)
    : streakText(streak, streakUnit);

  const lines: { key: string; sticker: React.ReactNode; text: string; under?: React.ReactNode }[] = [];
  if (streakLine) lines.push({ key: 'streak', sticker: <Lantern size={38} />, text: streakLine });
  if (resisted) {
    lines.push({
      key: 'resisted', sticker: <Shield size={38} />, text: temptationLine(resisted.total),
      under: <BlockedAppRows apps={resisted.apps} style={styles.apps} />,
    });
  }
  milestones.forEach(m => {
    lines.push({ key: m.key, sticker: <Badge id={m.key} earned size={38} />, text: m.text });
  });

  const subtitle = isStrike ? strikeMessage(strikeReason)
    : [nav.params.customName, focusMode && `${modeLabel(focusMode)} mode`].filter(Boolean).join(', ');

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingTop: top + 5 }, choosing && { paddingBottom: Math.max(20, bottom) }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View style={[styles.head, { paddingHorizontal: side }]}>
          {isStrike ? <OctoWorried size={116} /> : <OctoHappy size={116} />}
          <Txt t="title28" center accessibilityRole="header" style={styles.title}>
            {isStrike ? 'Session ended: strike' : 'Session complete'}
          </Txt>
          {!!subtitle && <Txt t="body14" tone="muted" center numberOfLines={isStrike ? undefined : 1} style={styles.subtitle}>{subtitle}</Txt>}
        </View>

        <View style={[styles.column, { paddingHorizontal: side }]}>
          {whileClosed && <Note icon="clock">Finished while Anchor was closed</Note>}

          <Stats items={stats} more={breakStats} />

          {canListApps(strikeApps) && (
            <Section title="What you tried to open">
              <Card><BlockedAppRows apps={strikeApps} inCard /></Card>
            </Section>
          )}

          {lines.length > 0 && (
            <Card>
              {lines.map((l, i) => (
                <View key={l.key} style={i > 0 && { borderTopWidth: 1, borderTopColor: c.hair }}>
                  <View style={styles.line}>
                    <View style={styles.sticker} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{l.sticker}</View>
                    <Txt t="body14" style={styles.lineText}>{l.text}</Txt>
                  </View>
                  {l.under}
                </View>
              ))}
            </Card>
          )}

          {!!recallId && <RecallPrompt key={recallId} sessionId={recallId} token={nav.token} onStep={setRecallStep} />}

          {/* A Hard strike keeps the apps blocked; the tag unblocks them. */}
          <StrikeLockCard nav={nav} />
        </View>
      </ScrollView>

      {!choosing && (
        <View style={[styles.bar, { paddingHorizontal: side, paddingBottom: Math.max(20, bottom - 12) }]}>
          {/* While the Recall card has its Save, that is the main button. Leaving skips the note. */}
          <Button
            kind={step === 'note' ? 'secondary' : 'primary'}
            label={isStrike ? 'Back to dashboard' : 'Done'}
            onPress={() => nav.reset('Dashboard')}
          />
          <Pressable
            style={({ pressed }) => [styles.another, pressed && styles.pressed]}
            onPress={() => nav.navigate('CreateSession')}
            hitSlop={2}
            accessibilityRole="button"
          >
            <Txt t="body15">Start another</Txt>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen:   { flex: 1 },
  content:  { paddingBottom: 12 },
  head:     { alignItems: 'center' },
  title:    { marginTop: 10 },
  subtitle: { lineHeight: 20, marginTop: 2 },
  column:   { paddingTop: 16, gap: 12 },

  line:     { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 3, paddingLeft: 12, paddingRight: 16 },
  lineText: { flex: 1 },
  sticker:  { width: 38, height: 38 },
  apps:     { paddingLeft: 60, paddingRight: 16, paddingBottom: 8 },   // under the words of its line

  bar:      { paddingTop: 10, gap: 10 },
  another:  { height: 40, alignItems: 'center', justifyContent: 'center' },
  pressed:  { opacity: 0.7 },
});
