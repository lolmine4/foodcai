import React, { useState } from 'react';
import Icon from './Icon';
import { supabase } from '../supabase';
import { authError } from '../authErrors';

const MIN_LENGTH = 6;

export default function PasswordReset({ onDone, onCancel }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [state, setState] = useState('idle');

  const tooShort = password.length > 0 && password.length < MIN_LENGTH;
  const mismatch = confirm.length > 0 && password !== confirm;
  const ready = password.length >= MIN_LENGTH && password === confirm;

  const submit = async (event) => {
    event.preventDefault();
    if (!ready || state === 'saving') return;
    setState('saving');
    setMessage('');
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setState('success');
      window.setTimeout(onDone, 1600);
    } catch (error) {
      setState('error');
      setMessage(authError(error));
    }
  };

  if (state === 'success') return <div className="auth-shell"><section className="auth-card card">
    <div className="auth-logo success"><Icon name="check" size={34}/></div>
    <span className="auth-brand">FOODCAI<i>AI-powered Nutrition Tracker</i></span>
    <h1>Пароль обновлён</h1>
    <p>Новый пароль сохранён. Открываем дневник…</p>
  </section></div>;

  return <div className="auth-shell"><section className="auth-card card">
    <div className="auth-logo"><Icon name="spark" size={34}/></div>
    <span className="auth-brand">FOODCAI<i>AI-powered Nutrition Tracker</i></span>
    <h1>Новый пароль</h1>
    <p>Придумайте пароль, которым будете входить дальше</p>
    <form className="form-stack" onSubmit={submit}>
      <label><span>Новый пароль</span><input required autoFocus minLength={MIN_LENGTH} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={`Минимум ${MIN_LENGTH} символов`}/></label>
      <label><span>Повторите пароль</span><input required minLength={MIN_LENGTH} type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Ещё раз"/></label>
      {tooShort && <div className="auth-hint">Минимум {MIN_LENGTH} символов</div>}
      {mismatch && <div className="auth-hint">Пароли не совпадают</div>}
      {message && <div className="auth-message">{message}</div>}
      <button className="primary-button" disabled={!ready || state === 'saving'}><Icon name="check"/>{state === 'saving' ? 'Сохраняем…' : 'Сохранить пароль'}</button>
    </form>
    <button className="auth-switch" type="button" onClick={onCancel}>Отмена — вернуться ко входу</button>
  </section></div>;
}
