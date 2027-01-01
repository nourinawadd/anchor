// frontend/screens/LoginScreen.tsx
// Login screen. Calls POST /auth/login, sets the global token on success.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { NavProps } from '../App';
import { apiFetch, setTokens } from '../api/client';
import { hMedium, hLight } from '../utils/haptics';
import { signInWithGoogle, signInWithApple, CANCELLED } from '../auth/social';
import { AuthCard, AuthField, AuthFoot, AuthPage } from '../components/auth/AuthPage';
import SocialRow from '../components/auth/SocialRow';
import { Button, LinkButton, Note } from '../ui';

type Errors = { email?: string; password?: string; api?: string };

export default function LoginScreen({ nav }: { nav: NavProps }) {
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [errors,   setErrors]   = useState<Errors>({});
  const [loading,  setLoading]  = useState(false);

  const validate = (): boolean => {
    const e: Errors = {};
    if (!email)                            e.email    = 'Email is required';
    else if (!/\S+@\S+\.\S+/.test(email)) e.email    = 'Enter a valid email address';
    if (!password)                         e.password = 'Password is required';
    else if (password.length < 8)         e.password = 'Must be at least 8 characters';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleLogin = async () => {
    if (!validate() || loading) return;
    hMedium();
    setLoading(true);
    try {
      const { accessToken, refreshToken, user } = await apiFetch<{
        accessToken: string; refreshToken: string; user: any;
      }>(
        '/auth/login', null,
        { method: 'POST', body: JSON.stringify({ email, password }) },
      );
      await setTokens({ accessToken, refreshToken });
      nav.setToken(accessToken);
      nav.updateUser({ name: user.name, email: user.email, hasPassword: user.hasPassword });
      nav.replace('Dashboard', { name: user.name, email: user.email });
    } catch (e: any) {
      if (e.code === 'EMAIL_UNVERIFIED') {
        // Correct password but unverified email — get a fresh code flowing
        // (fire-and-forget; the screen has its own resend) and go verify.
        apiFetch('/auth/resend-code', null, {
          method: 'POST', body: JSON.stringify({ email }),
        }).catch(() => {});
        nav.replace('VerifyEmail', { email });
        return;
      }
      setErrors({ api: e.message ?? 'Login failed. Check your credentials.' });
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
    <AuthPage title="Welcome back" sub="Sign in to continue your focus journey">
      <AuthCard>
        {errors.api && <Note icon="alert" tone="coral">{errors.api}</Note>}
        <AuthField
          label="Email" placeholder="alex@university.edu" error={errors.email}
          value={email} onChangeText={setEmail}
          keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
          textContentType="emailAddress" autoComplete="email"
        />
        <AuthField
          label="Password" placeholder="Your password" error={errors.password}
          value={password} onChangeText={setPassword}
          secureTextEntry autoCapitalize="none" autoCorrect={false}
          textContentType="password" autoComplete="current-password"
        />
        <View style={styles.forgot}>
          <LinkButton label="Forgot password?" onPress={() => nav.navigate('ForgotPassword', { email })} />
        </View>
        <Button label={loading ? 'Signing in…' : 'Sign in'} onPress={handleLogin} disabled={loading} />
      </AuthCard>
      <SocialRow onPress={handleSocial} disabled={loading} above={24} below={16} />
      <AuthFoot text="Don't have an account?" link="Sign up" onPress={() => nav.navigate('SignUp')} space={24} />
    </AuthPage>
  );
}

const styles = StyleSheet.create({
  forgot: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: -4 },
});
