import { useState } from 'react';
import { View } from 'react-native';
import { backend } from '../backend';
import { Button, C, Dish, Field, H, Note, Page, T } from '../components/ui';

type Mode = 'welcome' | 'up' | 'in' | 'forgot' | 'code';
const TITLE = { up: 'Create your account', in: 'Welcome back', forgot: 'Reset your password', code: 'Check your email' };
const ACTION = { up: 'Create account', in: 'Log in', forgot: 'Email me a code', code: 'Save new password' };

export function Welcome({ onDone, onHow }: { onDone: () => void; onHow: () => void }) {
  const [mode, setMode] = useState<Mode>('welcome');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const to = (m: Mode, note = '') => { setMode(m); setMsg(note); setPw(''); };

  if (mode === 'welcome')
    return (
      <Page full center color={C.wine}>
        <View style={{ alignItems: 'center' }}><Dish r={{ cuisine: 'Italian' }} size={230} /></View>
        <H style={{ color: C.white, fontSize: 60, lineHeight: 64 }}>SwipeDine</H>
        <T style={{ color: C.white, fontSize: 18, lineHeight: 26 }}>Swipe on restaurants. Match with a friend. Go to dinner.</T>
        <Button light title="Create account" onPress={() => to('up')} />
        <Button title="Log in" onPress={() => to('in')} style={{ borderColor: '#ffffff80', backgroundColor: C.white + '00' }} main />
        <Button main title="How it works" onPress={onHow} style={{ borderColor: 'transparent' }} />
      </Page>
    );

  const go = async () => {
    const mail = email.trim();
    if (mode === 'up' && !name.trim()) return setMsg('Add your first name.');
    if (!/^\S+@\S+\.\S+$/.test(mail)) return setMsg('Enter your email address.');
    if (mode === 'code' && !code.trim()) return setMsg('Enter the code from your email.');
    if (mode !== 'forgot' && pw.length < 8) return setMsg('Your password needs at least 8 characters.');
    setBusy(true);
    setMsg('');
    try {
      if (mode === 'forgot') {
        await backend.sendReset(mail);
        return to('code', backend.demo ? 'Demo: no email is sent. Any code works.' : 'If that email has an account, a code is on its way.');
      }
      if (mode === 'up') await backend.signUp(name.trim(), mail, pw);
      if (mode === 'in') await backend.signIn(mail, pw);
      if (mode === 'code') await backend.resetPassword(mail, code.trim(), pw);
      onDone();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page full center>
      <H>{TITLE[mode]}</H>
      {mode === 'up' && <Field label="First name" value={name} onChangeText={setName} maxLength={40} autoComplete="given-name" />}
      {mode !== 'code' && <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />}
      {mode === 'code' && <Field label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" />}
      {mode !== 'forgot' && <Field label={mode === 'code' ? 'New password' : 'Password'} value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} onSubmitEditing={go} />}
      {!!msg && <T accessibilityLiveRegion="polite">{msg}</T>}
      <Button main title={ACTION[mode]} onPress={go} disabled={busy} />
      {mode === 'in' && <Button plain title="Forgot your password?" onPress={() => to('forgot')} />}
      <Button plain title={mode === 'up' ? 'I already have an account' : mode === 'in' ? 'Create an account' : 'Back to log in'} onPress={() => to(mode === 'in' ? 'up' : 'in')} />
      {backend.demo && <Note style={{ fontSize: 14 }}>Demo: nothing goes online, and your password isn’t checked or saved. Use a made-up one.</Note>}
    </Page>
  );
}
