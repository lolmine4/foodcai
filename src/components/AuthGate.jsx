import React, { useState } from 'react';
import Icon from './Icon';
import { authLinkError, supabase } from '../supabase';
import { authError, linkErrorMessage } from '../authErrors';

const titles = { signin: 'Войти', signup: 'Создать аккаунт', reset: 'Восстановить пароль' };
const subtitles = {
  signin: 'Один аккаунт для телефона и компьютера',
  signup: 'Один аккаунт для телефона и компьютера',
  reset: 'Пришлём ссылку для смены пароля на почту',
};

export default function AuthGate() {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState(authLinkError ? linkErrorMessage(authLinkError) : '');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const switchMode = (next) => { setMode(next); setMessage(''); setSent(false); };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
        if (error) throw error;
        // Do not reveal whether the address exists — Supabase answers the same either way.
        setSent(true);
        return;
      }
      const result = mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) setMessage('Проверьте почту и подтвердите регистрацию');
    } catch (error) {
      setMessage(authError(error));
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'reset' && sent) return <div className="auth-shell"><section className="auth-card card">
    <div className="auth-logo success"><Icon name="check" size={34}/></div>
    <span className="auth-brand">FOODCAI<i>AI-powered Nutrition Tracker</i></span>
    <h1>Письмо отправлено</h1>
    <p>Если аккаунт с адресом {email.trim()} существует, ссылка для смены пароля уже в почте. Она действует ограниченное время.</p>
    <button className="secondary-button auth-wide" type="button" onClick={() => switchMode('signin')}>Вернуться ко входу</button>
    <button className="auth-switch" type="button" onClick={() => setSent(false)}>Отправить ещё раз</button>
  </section></div>;

  return <div className="auth-shell"><section className="auth-card card">
    <div className="auth-logo"><Icon name="spark" size={34}/></div>
    <span className="auth-brand">FOODCAI<i>AI-powered Nutrition Tracker</i></span>
    <h1>{titles[mode]}</h1>
    <p>{subtitles[mode]}</p>
    <form className="form-stack" onSubmit={submit}>
      <label><span>Email</span><input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com"/></label>
      {mode !== 'reset' && <label><span>Пароль</span><input required minLength="6" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Минимум 6 символов"/></label>}
      {message && <div className="auth-message">{message}</div>}
      <button className="primary-button" disabled={busy}>{busy ? 'Подождите…' : mode === 'reset' ? 'Отправить ссылку' : titles[mode]}</button>
    </form>
    {mode === 'signin' && <button className="auth-link" type="button" onClick={() => switchMode('reset')}>Забыли пароль?</button>}
    <button className="auth-switch" type="button" onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}>
      {mode === 'signin' ? 'Нет аккаунта? Создать' : mode === 'signup' ? 'Уже есть аккаунт? Войти' : 'Вспомнили пароль? Войти'}
    </button>
  </section></div>;
}
