// The user's NFC tags: register a new one (scan, then name it), rename or remove
// one. Opened from Settings, from New session and from an unknown tag.
import React, { useState, useEffect } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps, UserTag } from '../App';
import BottomBar from '../components/BottomBar';
import Dialog, { DialogButtons, DialogText } from '../components/Dialog';
import { apiFetch } from '../api/client';
import {
  Button, Card, Field, GUTTER, Icon, LinkButton, Picture, Row, ScanPulse, Section, SubHeader, Txt,
} from '../ui';
import { initNFC, readTag, cancelScan, isNFCSupported } from '../utils/nfc';
import { hMedium, hSuccess, hWarning, hError } from '../utils/haptics';
import { useResponsive } from '../utils/responsive';

type ScanPhase = 'idle' | 'scanning' | 'naming' | 'saving';

export default function NFCSetupScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const [scanPhase, setScanPhase]   = useState<ScanPhase>('idle');
  const [scannedUid, setScannedUid] = useState('');
  const { top } = useSafeAreaInsets();
  const [labelInput, setLabelInput] = useState('');
  const [nfcReady,   setNfcReady]   = useState(false);

  // Edit (rename / view id / remove) sheet state.
  const [editTag,   setEditTag]   = useState<UserTag | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editBusy,  setEditBusy]  = useState(false);

  // Opened from New Session ("Add an NFC tag"): a saved tag returns there.
  const cameFromNewSession = nav.params.from === 'CreateSession';

  useEffect(() => {
    initNFC()
      .then(() => isNFCSupported())
      .then(supported => setNfcReady(supported))
      .catch(() => setNfcReady(false));
  }, []);

  const openScanModal = async () => {
    if (!nfcReady) {
      Alert.alert('NFC Not Available', 'This device does not support NFC.');
      return;
    }
    hMedium();
    setScanPhase('scanning');
    try {
      const uid = await readTag();

      // Check if already registered on this account
      const already = nav.userTags.some(t => t.tagId.uid === uid);
      if (already) {
        hWarning();
        Alert.alert('Already Registered', 'This tag is already linked to your account.');
        setScanPhase('idle');
        return;
      }

      hSuccess();
      setScannedUid(uid);
      setLabelInput('');
      setScanPhase('naming');
    } catch (e: any) {
      setScanPhase('idle');
      const msg: string = e?.message ?? String(e) ?? '';
      if (!/cancel/i.test(msg)) {
        hError();
        Alert.alert('Scan Failed', msg || 'NFC scan failed. Try again.');
      }
    }
  };

  const cancelModal = () => {
    cancelScan();
    setScanPhase('idle');
    setScannedUid('');
    setLabelInput('');
  };

  const saveTag = async () => {
    const label = labelInput.trim();
    if (!label) return;
    setScanPhase('saving');
    try {
      await apiFetch('/user/nfc-tags', nav.token, {
        method: 'POST',
        body: JSON.stringify({ uid: scannedUid, label }),
      });
      hSuccess();
      nav.refreshTags();
      setScanPhase('idle');
      setScannedUid('');
      setLabelInput('');
      if (cameFromNewSession) nav.backTo('CreateSession');
    } catch (e: any) {
      setScanPhase('naming');
      hError();
      Alert.alert('Error', e?.message ?? 'Failed to save tag. Try again.');
    }
  };

  // ── Edit sheet ──────────────────────────────────────────────────────────────
  const openEdit = (tag: UserTag) => {
    setEditTag(tag);
    setEditLabel(tag.label);
  };

  const closeEdit = () => {
    setEditTag(null);
    setEditLabel('');
    setEditBusy(false);
  };

  const saveRename = async () => {
    if (!editTag) return;
    const label = editLabel.trim();
    if (!label || label === editTag.label) { closeEdit(); return; }
    setEditBusy(true);
    try {
      await apiFetch(`/user/nfc-tags/${editTag._id}`, nav.token, {
        method: 'PATCH',
        body: JSON.stringify({ label }),
      });
      nav.refreshTags();
      closeEdit();
    } catch (e: any) {
      setEditBusy(false);
      Alert.alert('Error', e?.message ?? 'Failed to rename tag.');
    }
  };

  const deleteTag = (tag: UserTag) => {
    Alert.alert(
      'Remove Tag',
      `Remove "${tag.label}" from your account?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiFetch(`/user/nfc-tags/${tag._id}`, nav.token, { method: 'DELETE' });
              nav.refreshTags();
              closeEdit();
            } catch (e: any) {
              Alert.alert('Error', e?.message ?? 'Failed to remove tag.');
            }
          },
        },
      ],
    );
  };

  const formatUid = (uid: string) =>
    uid.length > 14 ? uid.slice(0, 11) + '…' : uid;

  return (
    <View style={s.root}>
      <ScrollView
        style={s.root}
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: 12 }}
        showsVerticalScrollIndicator={false}
      >
        <SubHeader title="NFC tags" onBack={nav.goBack} top={top} />

        <View style={s.column}>
          {nav.userTags.length === 0 ? (
            <Card style={s.empty}>
              <Picture name="tag-logo" size={96} />
              <Txt t="head17" center>No tags yet</Txt>
              <Txt t="body14" tone="muted" center>
                Register an NFC tag to verify your physical presence at your focus location.
              </Txt>
            </Card>
          ) : (
            <Section title="Registered tags" foot="Tap a tag to rename or remove it.">
              <Card>
                {nav.userTags.map((tag, i) => (
                  <Row
                    key={tag._id}
                    first={i === 0}
                    lead={<Picture name="tag-logo" size={40} />}
                    title={tag.label}
                    detail={formatUid(tag.tagId.uid)}
                    end={<Icon name="next" size={16} />}
                    onPress={() => openEdit(tag)}
                  />
                ))}
              </Card>
            </Section>
          )}
        </View>
      </ScrollView>

      <BottomBar pill={nav.hasLiveSession}>
        <Button
          icon="nfc"
          label={nfcReady ? 'Register a new tag' : 'NFC not available'}
          onPress={openScanModal}
          disabled={!nfcReady}
        />
      </BottomBar>

      {/* Register a new tag: scan it, then name it. */}
      <Dialog visible={scanPhase !== 'idle'} atTop={scanPhase === 'scanning'}>
        {scanPhase === 'scanning' ? (
          <>
            <View style={s.pulse}><ScanPulse compact /></View>
            <DialogText title="Hold tag to iPhone" text="Bring your NFC tag close to the top of your phone." />
            <Button kind="secondary" label="Cancel" onPress={cancelModal} />
          </>
        ) : (
          <>
            <Picture name="tag-logo" size={104} style={s.tag} />
            <DialogText title="Tag detected" text="Give this tag a name you’ll recognise." space={4} small={`ID ${scannedUid}`} />
            <Field
              label="Tag name"
              placeholder="e.g. Desk tag, Library"
              value={labelInput}
              onChangeText={setLabelInput}
              maxLength={32}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={saveTag}
              editable={scanPhase !== 'saving'}
            />
            <DialogButtons
              onCancel={cancelModal}
              cancelDisabled={scanPhase === 'saving'}
              action={{ label: 'Save tag', onPress: saveTag, disabled: !labelInput.trim(), busy: scanPhase === 'saving', busyLabel: 'Saving…' }}
            />
          </>
        )}
      </Dialog>

      {/* Rename or remove a tag */}
      <Dialog visible={editTag !== null} onRequestClose={closeEdit}>
        <Picture name="tag-logo" size={104} style={s.tag} />
        <DialogText title="Edit tag" small={`ID ${editTag?.tagId.uid}`} />
        <Field
          label="Tag name"
          placeholder="e.g. Desk tag, Library"
          value={editLabel}
          onChangeText={setEditLabel}
          maxLength={32}
          returnKeyType="done"
          onSubmitEditing={saveRename}
          editable={!editBusy}
        />
        <DialogButtons
          onCancel={closeEdit}
          cancelDisabled={editBusy}
          action={{ label: 'Save', onPress: saveRename, disabled: !editLabel.trim(), busy: editBusy }}
        />
        <View style={s.remove}>
          <LinkButton tone="danger" label="Remove tag" onPress={() => editTag && deleteTag(editTag)} disabled={editBusy} />
        </View>
      </Dialog>
    </View>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1 },
  column: { paddingTop: 16, paddingHorizontal: GUTTER, gap: 20 },
  empty:  { alignItems: 'center', gap: 6, padding: 20 },
  pulse:  { alignSelf: 'center', marginTop: 12, marginBottom: 8 },
  tag:    { alignSelf: 'center' },
  remove: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
