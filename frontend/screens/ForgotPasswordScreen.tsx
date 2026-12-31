// frontend/screens/ForgotPasswordScreen.tsx
// Forgot-password flow in one screen, two phases:
//   1. 'email' — enter the account email; we POST /auth/forgot-password.
//   2. 'reset' — enter the emailed 6-digit code + a new password; we POST
//      /auth/reset-password, which (on success) returns the same token pair as
//      /login and flows straight into the Dashboard.
import React, { useState, useEffect } from 'react';
import { NavProps } from '../App';
import { apiFetch, setTokens } from '../api/client';
import { AuthCard, AuthField, AuthFoot, AuthPage } from '../components/auth/AuthPage';
import { CODE_LENGTH, CodeInput, ResendCode } from '../components/auth/CodeInput';
import { Button, Buoy, Note } from '../ui';

const RESEND_SECONDS = 60;
const MIN_PASSWORD   = 8;

// Under which field the error goes; 'form' is a message from the server.
type ErrorAt = 'email' | 'code' | 'password' | 'confirm' | 'form';

export default function ForgotPasswordScreen({ nav }: { nav: NavProps }) {
  const [phase,    setPhase]    = useState<'email' | 'reset'>('email');
  const [email,    setEmail]    = useState(nav.params.email ?? '');
  const [code,     setCode]     = useState('');
  const [password, setPassword] = useState('');
  const [confirm,  setConfirm]  = useState('');

  const [error,    setError]    = useState<{ at: ErrorAt; text: string } | null>(null);
  const [info,     setInfo]     = useState<string | null>(null);
  const [loading,  setLoading]  = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Tick the resend cooldown down once per second.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const validEmail = /\S+@\S+\.\S+/.test(email.trim());

  // Phase 1 (and resend): request a reset code. The backend 404s with NO_ACCOUNT
  // when the email isn't registered (we surface that and stay put); a 429 means a
  // code was already sent recently, so we still advance to let them enter it.
  const requestCode = async (isResend = false) => {
    if (loading) return;
    if (!validEmail) { setError({ at: 'email', text: 'Enter a valid email address' }); return; }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      await apiFetch('/auth/forgot-password', null, {
        method: 'POST',
        body:   JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setPhase('reset');
      setCooldown(RESEND_SECONDS);
      setInfo(isResend
        ? 'A new code is on its way — check your inbox (and spam).'
        : 'A 6-digit code is on its way — check your inbox (and spam).');
    } catch (e: any) {
      if (e.status === 429) {
        // A code was already sent within the cooldown — let them enter it.
        setPhase('reset');
        setInfo('A code was already sent recently — check your inbox (and spam).');
      } else {
        // NO_ACCOUNT (404) and other errors: surface and stay on the email step.
        setError({ at: 'form', text: e.message ?? 'Could not send the code. Try again.' });
      }
    } finally {
      setLoading(false);
    }
  };

  // Phase 2: verify the code + set the new password, then auto-login.
  const submitReset = async () => {
    if (loading) return;
    if (code.trim().length !== CODE_LENGTH) { setError({ at: 'code', text: 'Enter the 6-digit code' }); return; }
    if (password.length < MIN_PASSWORD)      { setError({ at: 'password', text: `Password must be at least ${MIN_PASSWORD} characters` }); return; }
    if (password !== confirm)                { setError({ at: 'confirm', text: 'Passwords do not match' }); return; }
    setLoading(true);
    setError(null);
    try {
      const { accessToken, refreshToken, user } = await apiFetch<{
        accessToken: string; refreshToken: string; user: any;
      }>('/auth/reset-password', null, {
        method: 'POST',
        body:   JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim(), newPassword: password }),
      });
      await setTokens({ accessToken, refreshToken });
      nav.setToken(accessToken);
      nav.updateUser({ name: user.name, email: user.email, hasPassword: user.hasPassword });
      nav.replace('Dashboard', { name: user.name, email: user.email });
    } catch (e: any) {
      if (e.code === 'CODE_EXPIRED' || e.code === 'CODE_LOCKED') {
        setCode('');
        setError({ at: 'form', text: `${e.message} — tap "Resend code".` });
      } else {
        setError({ at: 'form', text: e.message ?? 'Reset failed. Try again.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const at = (field: ErrorAt) => (error?.at === field ? error.text : undefined);
  const messages = (
    <>
      {error?.at === 'form' && <Note icon="alert" tone="coral">{error.text}</Note>}
      {info && <Note icon="check" tone="sea">{info}</Note>}
    </>
  );
  const foot = <AuthFoot text="Remembered it?" link="Back to sign in" onPress={() => nav.navigate('Login')} />;

  if (phase === 'email') {
    return (
      <AuthPage
        key="email"
        title="Reset password"
        sub="Enter your email and we’ll send you a 6-digit reset code."
        sticker={size => <Buoy size={size} />}
      >
        <AuthCard>
          {messages}
          <AuthField
            label="Email" placeholder="alex@university.edu" error={at('email')}
            value={email} onChangeText={setEmail}
            keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            textContentType="emailAddress" autoComplete="email" autoFocus
          />
          <Button
            label={loading ? 'Sending…' : 'Send reset code'}
            onPress={() => requestCode(false)}
            disabled={loading || !validEmail}
          />
        </AuthCard>
        {foot}
      </AuthPage>
    );
  }

  return (
    <AuthPage
      key="reset"
      title="Choose a new password"
      sub={`Enter the code we sent to ${email.trim().toLowerCase()}.`}
    >
      <AuthCard>
        {messages}
        <CodeInput value={code} onChange={setCode} error={at('code')} />
        <AuthField
          label="New password" placeholder="At least 8 characters" error={at('password')}
          value={password} onChangeText={setPassword} secureTextEntry
          textContentType="newPassword" autoComplete="new-password" autoCapitalize="none" autoCorrect={false}
        />
        <AuthField
          label="Confirm password" placeholder="Type it again" error={at('confirm')}
          value={confirm} onChangeText={setConfirm} secureTextEntry
          textContentType="newPassword" autoComplete="new-password" autoCapitalize="none" autoCorrect={false}
        />
        <Button label={loading ? 'Resetting…' : 'Reset password'} onPress={submitReset} disabled={loading} />
        <ResendCode cooldown={cooldown} onPress={() => requestCode(true)} disabled={loading} />
      </AuthCard>
      {foot}
    </AuthPage>
  );
}
