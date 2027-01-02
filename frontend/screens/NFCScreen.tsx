import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import { initNFC, readTag, cancelScan, isNFCSupported } from '../utils/nfc';
import { hSuccess, hWarning, hError } from '../utils/haptics';
import {
  Button, Card, GUTTER, Icon, OctoHappy, OctoThinking, OctoWorried, ScanPulse, Txt, useUI,
} from '../ui';
import { useScreenEvents } from '../utils/screenEvents';

type Phase = 'scanning' | 'success' | 'error' | 'unregistered';

const START_DELAY_MS = 900;   // "Tag connected!" shows this long before the session starts
const SMALL_PHONE = 750;      // shorter than this, the smaller tag leaves room for the words
const FAILED = 'Something went wrong. Hold the tag still at the top of your iPhone and try again.';

export default function NFCScreen({ nav }: { nav: NavProps }) {
  const c = useUI();
  const { top, bottom } = useSafeAreaInsets();
  const small = useWindowDimensions().height < SMALL_PHONE;
  const [phase,   setPhase]   = useState<Phase>('scanning');
  const [tagId,   setTagId]   = useState('');
  const [tagName, setTagName] = useState('');
  const [errMsg,  setErrMsg]  = useState('');
  const startTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connected = (id: string, name: string) => {
    hSuccess();
    setTagId(id);
    setTagName(name);
    setPhase('success');
    startTimer.current = setTimeout(() => nav.navigate('ActiveSession', { ...nav.params, nfcTag: id }), START_DELAY_MS);
  };

  const startScan = async () => {
    setPhase('scanning');
    setErrMsg('');

    try {
      const supported = await isNFCSupported();
      if (!supported) {
        setErrMsg('NFC is not supported on this device.');
        setPhase('error');
        return;
      }

      await initNFC();
      const uid = await readTag();

      // Validate against the user's registered tags
      const match = nav.userTags.find(t => t.tagId.uid === uid);
      if (!match) {
        hWarning();
        setPhase('unregistered');
        return;
      }

      connected(uid, match.label);
    } catch (e: any) {
      const msg: string = e?.message ?? String(e) ?? '';
      // Treat "user cancelled" as a silent retry; surface everything else.
      if (/cancel/i.test(msg)) {
        setPhase('scanning');
        return;
      }
      hError();
      console.warn('[nfc] scan failed', msg);
      setPhase('error');
    }
  };

  const stop = () => {
    cancelScan();
    if (startTimer.current) clearTimeout(startTimer.current);   // went back: don't start
  };
  useEffect(() => {
    startScan();
    return stop;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useScreenEvents({ onLeave: stop });   // at once, not when the slide is over

  const buttons = phase === 'unregistered' || phase === 'error';

  return (
    <View style={styles.screen}>
      {phase !== 'success' && (
        <Pressable
          style={({ pressed }) => [styles.back, { top: top + 9 }, pressed && styles.pressed]}
          onPress={() => { cancelScan(); nav.goBack(); }}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Icon name="arrow" size={24} />
        </Pressable>
      )}

      {/* iOS covers the lower half with its own NFC sheet while it scans, and for
          a moment after. So everything starts at the top, not in the middle as
          on the boards, and stays at the same place in every phase. */}
      <View pointerEvents="box-none" style={[styles.body, { top: top + 20 }]}>
        {phase === 'scanning' && (
          <>
            <View style={styles.pulse}><ScanPulse compact={small} /></View>
            <Txt t="title26" center numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} accessibilityRole="header" style={styles.hold}>
              Hold NFC tag to phone
            </Txt>
            <Txt t="body15" tone="muted" center style={[styles.text, styles.holdText]}>
              Bring your NFC tag close to the top of your iPhone to link it to this session.
            </Txt>
            <View style={styles.status}>
              <View style={[styles.dot, { backgroundColor: c.primary }]} />
              <Txt t="label13" style={styles.statusText}>Scanning for NFC tag…</Txt>
            </View>
          </>
        )}

        {phase === 'success' && (
          <>
            <OctoHappy size={170} />
            <Txt t="title26" center accessibilityRole="header" style={styles.title}>Tag connected!</Txt>
            <Txt t="body15" tone="muted" center style={styles.text}>Starting your session…</Txt>
            <Card style={styles.tag}>
              <View style={styles.tagRow}>
                {!!tagName && <Txt t="body15" center numberOfLines={1} style={styles.tagName}>{tagName}</Txt>}
                <Txt t="body14" tone="muted" center numberOfLines={1} style={!tagName && styles.tagName}>{tagId}</Txt>
              </View>
            </Card>
          </>
        )}

        {phase === 'unregistered' && (
          <>
            <OctoThinking size={150} />
            <Txt t="title26" center accessibilityRole="header" style={styles.title}>Unknown tag</Txt>
            <Txt t="body15" tone="muted" center style={styles.text}>
              This tag isn’t registered to your account. Register it in Settings, under NFC tags.
            </Txt>
          </>
        )}

        {phase === 'error' && (
          <>
            <OctoWorried size={150} />
            <Txt t="title26" center accessibilityRole="header" style={styles.title}>Scan failed</Txt>
            <Txt t="body15" tone="muted" center style={styles.text}>{errMsg || FAILED}</Txt>
          </>
        )}
      </View>

      {buttons && (
        <View style={[styles.buttons, { bottom: Math.max(20, bottom) }]}>
          <Button label="Try again" onPress={startScan} />
          {phase === 'unregistered' && (
            <Button
              kind="secondary"
              label="Set up tags"
              onPress={() => { cancelScan(); nav.replace('NFCSetup', { from: 'CreateSession' }); }}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1 },
  back:    { position: 'absolute', left: 10, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  body: {
    position: 'absolute', left: 0, right: 0, paddingHorizontal: 32, alignItems: 'center',
  },

  pulse:      { marginBottom: 20 },
  hold:       { lineHeight: 31 },
  holdText:   { marginTop: 8, maxWidth: 310 },
  status:     { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  dot:        { width: 8, height: 8, borderRadius: 4 },
  statusText: { lineHeight: 19 },

  title: { marginTop: 26 },
  text:  { lineHeight: 22, marginTop: 10, maxWidth: 300 },

  tag:     { marginTop: 24, minWidth: 210, maxWidth: '100%' },
  tagRow:  { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingVertical: 4, paddingHorizontal: 16 },
  tagName: { flexGrow: 1, flexShrink: 1 },

  buttons: { position: 'absolute', left: GUTTER, right: GUTTER, gap: 10 },
});
