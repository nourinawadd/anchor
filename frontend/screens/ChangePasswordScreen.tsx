// frontend/screens/ChangePasswordScreen.tsx
// Authenticated change-password, reached from Profile. POSTs
// /auth/change-password with the current + new password. The backend revokes
// all existing sessions and returns a fresh token pair, which we swap in so
// this device stays signed in while other devices are logged out.
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavProps } from '../App';
import { AuthCard, AuthField } from '../components/auth/AuthPage';
import { Button, GUTTER, Note, SubHeader, Txt } from '../ui';
import { useResponsive } from '../utils/responsive';
import { apiFetch, setTokens } from '../api/client';

const MIN_PASSWORD = 8;

// Under which field the error goes; 'form' is a message from the server.
type ErrorAt = 'current' | 'next' | 'confirm' | 'form';

export default function ChangePasswordScreen({ nav }: { nav: NavProps }) {
  const { top, bottom } = useSafeAreaInsets();
  const { sidePadding } = useResponsive();
  const [current, setCurrent] = useState('');
  const [next,    setNext]    = useState('');
  const [confirm, setConfirm] = useState('');
  const [error,   setError]   = useState<{ at: ErrorAt; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (loading) return;
    if (!current)                    { setError({ at: 'current', text: 'Enter your current password' }); return; }
    if (next.length < MIN_PASSWORD)  { setError({ at: 'next', text: `New password must be at least ${MIN_PASSWORD} characters` }); return; }
    if (next === current)            { setError({ at: 'next', text: 'New password must be different from the current one' }); return; }
    if (next !== confirm)            { setError({ at: 'confirm', text: 'Passwords do not match' }); return; }
    setLoading(true);
    setError(null);
    try {
      const { accessToken, refreshToken } = await apiFetch<{
        accessToken: string; refreshToken: string; user: any;
      }>('/auth/change-password', null, {
        method: 'POST',
        body:   JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      // Swap in the fresh pair so this device isn't logged out by the revocation.
      await setTokens({ accessToken, refreshToken });
      nav.setToken(accessToken);
      Alert.alert('Password changed', 'Your password has been updated. Other devices have been signed out.');
      nav.backTo('Settings');
    } catch (e: any) {
      setError({ at: 'form', text: e.message ?? 'Could not change your password. Try again.' });
    } finally {
      setLoading(false);
    }
  };

  const at = (field: ErrorAt) => (error?.at === field ? error.text : undefined);

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: sidePadding, paddingBottom: Math.max(34, bottom) + (nav.hasLiveSession ? 60 : 0) }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <SubHeader title="Change password" onBack={nav.goBack} top={top} />

        <View style={s.column}>
          <Txt t="body14" tone="muted" style={s.intro}>Changing it signs you out everywhere else.</Txt>

          <AuthCard>
            {error?.at === 'form' && <Note icon="alert" tone="coral">{error.text}</Note>}
            <AuthField
              label="Current password" placeholder="Current password" error={at('current')}
              value={current} onChangeText={setCurrent} secureTextEntry autoFocus
              textContentType="password" autoComplete="current-password" autoCapitalize="none" autoCorrect={false}
            />
            <AuthField
              label="New password" placeholder="At least 8 characters" error={at('next')}
              value={next} onChangeText={setNext} secureTextEntry
              textContentType="newPassword" autoComplete="new-password" autoCapitalize="none" autoCorrect={false}
            />
            <AuthField
              label="Confirm new password" placeholder="Type it again" error={at('confirm')}
              value={confirm} onChangeText={setConfirm} secureTextEntry
              textContentType="newPassword" autoComplete="new-password" autoCapitalize="none" autoCorrect={false}
            />
            <Button label="Update password" onPress={submit} busy={loading} busyLabel="Updating…" />
          </AuthCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1 },
  column: { paddingTop: 6, paddingHorizontal: GUTTER, gap: 16 },
  intro:  { lineHeight: 20 },
});
