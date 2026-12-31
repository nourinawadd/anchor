// frontend/screens/SignUpScreen.tsx
// Registration screen. Calls POST /auth/register, sets the global token on success.
import React, { useState } from 'react';
import { NavProps } from '../App';
import { apiFetch, setTokens } from '../api/client';
import { hMedium, hLight } from '../utils/haptics';
import { signInWithGoogle, signInWithApple, CANCELLED } from '../auth/social';
import { AuthCard, AuthField, AuthFoot, AuthPage } from '../components/auth/AuthPage';
import SocialRow from '../components/auth/SocialRow';
import { Button, Note } from '../ui';

type Errors = { name?: string; email?: string; password?: string; api?: string };

export default function SignUpScreen({ nav }: { nav: NavProps }) {
  const [name,     setName]     = useState('');
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [errors,   setErrors]   = useState<Errors>({});
  const [loading,  setLoading]  = useState(false);

  const validate = (): boolean => {
    const e: Errors = {};
    if (!name.trim())                         e.name     = 'Full name is required';
    else if (name.trim().length < 2)          e.name     = 'Name must be at least 2 characters';
    if (!email)                               e.email    = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(email))    e.email    = 'Enter a valid email address';
    if (!password)                            e.password = 'Password is required';
    else if (password.length < 8)            e.password = 'Must be at least 8 characters';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSignUp = async () => {
    if (!validate() || loading) return;
    hMedium();
    setLoading(true);
    try {
      const res = await apiFetch<{
        accessToken?: string; refreshToken?: string; user?: any;
        verificationRequired?: boolean; email?: string;
      }>(
        '/auth/register', null,
        { method: 'POST', body: JSON.stringify({ name: name.trim(), email, password }) },
      );
      // Backend with email verification enabled returns no tokens — the user
      // exchanges the emailed code for them on the verification screen.
      if (res.verificationRequired) {
        nav.replace('VerifyEmail', { email: res.email ?? email });
        return;
      }
      const { accessToken, refreshToken, user } = res as {
        accessToken: string; refreshToken: string; user: any;
      };
      await setTokens({ accessToken, refreshToken });
      nav.setToken(accessToken);
      nav.updateUser({ name: user.name, email: user.email, hasPassword: user.hasPassword });
      nav.replace('Dashboard', { name: user.name, email: user.email });
    } catch (e: any) {
      setErrors({ api: e.message ?? 'Registration failed. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  const handleSocial = async (provider: 'google' | 'apple') => {
    if (loading) return;
    hLight();
    setLoading(true);
    setErrors({});
    try {
      const result = provider === 'google'
        ? await signInWithGoogle()
        : await signInWithApple();
      if (result === CANCELLED) return;               // user dismissed the sheet
      const { accessToken, refreshToken, user } = result;
      await setTokens({ accessToken, refreshToken });
      nav.setToken(accessToken);
      nav.updateUser({ name: user.name, email: user.email, hasPassword: user.hasPassword });
      nav.replace('Dashboard', { name: user.name, email: user.email });
    } catch (e: any) {
      setErrors({ api: e.message ?? 'Sign-in failed. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPage title="Create your account" sub="Track your focus journey across devices">
      <AuthCard>
        {errors.api && <Note icon="alert" tone="coral">{errors.api}</Note>}
        <AuthField
          label="Full name" placeholder="Alex Chen" error={errors.name}
          value={name} onChangeText={setName}
          textContentType="name" autoComplete="name"
        />
        <AuthField
          label="Email" placeholder="alex@university.edu" error={errors.email}
          value={email} onChangeText={setEmail}
          keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
          textContentType="emailAddress" autoComplete="email"
        />
        <AuthField
          label="Password" placeholder="At least 8 characters" error={errors.password}
          value={password} onChangeText={setPassword}
          secureTextEntry autoCapitalize="none" autoCorrect={false}
          textContentType="newPassword" autoComplete="new-password"
        />
        <Button label={loading ? 'Creating…' : 'Create account'} onPress={handleSignUp} disabled={loading} />
      </AuthCard>
      <SocialRow onPress={handleSocial} disabled={loading} above={22} below={14} />
      <AuthFoot text="Already have an account?" link="Sign in" onPress={() => nav.navigate('Login')} />
    </AuthPage>
  );
}
