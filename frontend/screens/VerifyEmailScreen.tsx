// frontend/screens/VerifyEmailScreen.tsx
// Entered after sign-up (or a login that returns EMAIL_UNVERIFIED): the user
// types the 6-digit code from their inbox; success returns the same token pair
// as /login and flows straight into the Dashboard.
import React, { useState, useEffect } from 'react';
import { NavProps } from '../App';
import { apiFetch, setTokens } from '../api/client';
import { hSuccess, hError } from '../utils/haptics';
import { AuthCard, AuthFoot, AuthPage } from '../components/auth/AuthPage';
import { CODE_LENGTH, CodeInput, ResendCode } from '../components/auth/CodeInput';
import { Bottle, Button, Note } from '../ui';

const RESEND_SECONDS = 60;

export default function VerifyEmailScreen({ nav }: { nav: NavProps }) {
  const email = nav.params.email ?? '';

  const [code,     setCode]     = useState('');
  const [error,    setError]    = useState<string | null>(null);
  const [info,     setInfo]     = useState<string | null>(null);
  const [loading,  setLoading]  = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);   // a code was just sent

  // Tick the resend cooldown down once per second.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleVerify = async () => {
    if (loading || code.trim().length !== CODE_LENGTH) return;
    setLoading(true);
    setError(null);
    try {
      const { accessToken, refreshToken, user } = await apiFetch<{
        accessToken: string; refreshToken: string; user: any;
      }>('/auth/verify-email', null, {
        method: 'POST',
        body:   JSON.stringify({ email, code: code.trim() }),
      });
      await setTokens({ accessToken, refreshToken });
      hSuccess();
      nav.setToken(accessToken);
      nav.updateUser({ name: user.name, email: user.email, hasPassword: user.hasPassword });
      nav.replace('Dashboard', { name: user.name, email: user.email });
    } catch (e: any) {
      hError();
      setError(e.message ?? 'Verification failed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || loading) return;
    setError(null);
    setInfo(null);
    try {
      await apiFetch('/auth/resend-code', null, {
        method: 'POST',
        body:   JSON.stringify({ email }),
      });
      setInfo('A new code is on its way — check your inbox (and spam).');
      setCooldown(RESEND_SECONDS);
      setCode('');
    } catch (e: any) {
      setError(e.message ?? 'Could not resend the code.');
    }
  };

  return (
    <AuthPage
      title="Check your email"
      sub={`We sent a 6-digit code to ${email}.`}
      sticker={size => <Bottle size={size} />}
    >
      <AuthCard>
        {error && <Note icon="alert" tone="coral">{error}</Note>}
        {info  && <Note icon="check" tone="sea">{info}</Note>}
        <CodeInput value={code} onChange={setCode} />
        <Button
          label={loading ? 'Verifying…' : 'Verify'}
          onPress={handleVerify}
          disabled={loading || code.length !== CODE_LENGTH}
        />
        <ResendCode cooldown={cooldown} onPress={handleResend} />
      </AuthCard>
      <AuthFoot text="Wrong email?" link="Back to sign in" onPress={() => nav.navigate('Login')} />
    </AuthPage>
  );
}
