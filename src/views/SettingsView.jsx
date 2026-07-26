import React, { useEffect, useState } from 'react';
import { api } from '../api';
import Icon from '../components/Icon';
import ModelSelector from '../components/ModelSelector';
import LoadingState from '../components/LoadingState';
import Modal from '../components/Modal';
import { supabase } from '../supabase';

const openRouter = { hint: 'Auto подбирает модель отдельно для фото, текста и AI Coach.', link: 'https://openrouter.ai/keys', linkLabel: 'Получить ключ OpenRouter' };

export default function SettingsView({ onSaved, notify, account, cloudEnabled, onSignOut, canInstall, onInstall }) {
  const [form, setForm] = useState(null);
  const [aiForm, setAiForm] = useState(null);
  const [aiState, setAiState] = useState('idle');
  const [aiMessage, setAiMessage] = useState('');
  const [modelCatalog, setModelCatalog] = useState({ curated: [] });
  const [confirmTest, setConfirmTest] = useState(false);
  const [profileName, setProfileName] = useState(() => account?.user_metadata?.full_name || localStorage.getItem('nutrition-profile-name') || '');
  const [currentWeight, setCurrentWeight] = useState(null);
  const [profileState, setProfileState] = useState('idle');
  useEffect(() => {
    let active = true;
    Promise.allSettled([api.settings(), api.aiSettings(), api.weights()]).then(([settingsResult, aiResult, weightsResult]) => {
      if (!active) return;
      if (settingsResult.status === 'fulfilled') setForm(settingsResult.value);
      else { setForm({ calorie_goal: 2000, protein_goal: 160, fat_goal: 70, carbs_goal: 220 }); notify(settingsResult.reason?.message || 'Не удалось загрузить цели', true); }
      if (aiResult.status === 'fulfilled') setAiForm({ provider: aiResult.value.provider || 'openrouter', api_key: '', model: aiResult.value.model || 'auto', has_key: Boolean(aiResult.value.has_key) });
      else { setAiForm({ provider: 'openrouter', api_key: '', model: 'auto', has_key: false }); notify(aiResult.reason?.message || 'Не удалось загрузить настройки AI', true); }
      if (weightsResult.status === 'fulfilled') setCurrentWeight(weightsResult.value.at(-1)?.weight || null);
      else notify(weightsResult.reason?.message || 'Не удалось загрузить вес', true);
    });
    return () => { active = false; };
  }, [notify]);
  useEffect(() => {
    let active = true;
    api.aiModels().then((catalog) => { if (active) setModelCatalog(catalog); }).catch(() => {});
    return () => { active = false; };
  }, []);
  if (!form || !aiForm) return <div className="view-loading"><LoadingState icon="settings" title="Загружаем настройки" hint="Цели, аккаунт и параметры AI."/></div>;
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const setAi = (key) => (event) => setAiForm({ ...aiForm, [key]: event.target.value });
  const selectModel = (model) => { setAiForm({ ...aiForm, model }); setAiState('idle'); setAiMessage(''); };
  const saveProfile = async (event) => {
    event.preventDefault();
    setProfileState('saving');
    try {
      const name = profileName.trim();
      localStorage.setItem('nutrition-profile-name', name);
      if (cloudEnabled && supabase) {
        const { error } = await supabase.auth.updateUser({ data: { full_name: name } });
        if (error) throw error;
      }
      setProfileState('success');
      notify('✓ Профиль сохранён');
    } catch (error) {
      setProfileState('error');
      notify(error.message, true);
    }
  };
  const save = async (event) => { event.preventDefault(); try { await api.updateSettings(form); onSaved(); notify('✓ Цели обновлены'); } catch (error) { notify(error.message, true); } };
  const aiPayload = () => ({ provider: 'openrouter', model: aiForm.model, ...(aiForm.api_key ? { api_key: aiForm.api_key } : {}) });
  const saveAiSettings = async () => {
    setAiState('saving'); setAiMessage('');
    try { const saved = await api.updateAiSettings(aiPayload()); setAiForm({ ...aiForm, api_key: '', has_key: saved.has_key }); setAiState('success'); setAiMessage('Сохранено без тестового запроса'); notify('✓ Настройки AI сохранены'); } catch (error) { setAiState('error'); setAiMessage(error.message); }
  };
  const testAi = async () => {
    setConfirmTest(false);
    setAiState('checking'); setAiMessage('');
    try { await api.updateAiSettings(aiPayload()); const result = await api.testAiConnection(); setAiForm({ ...aiForm, api_key: '', has_key: true }); setAiState('success'); setAiMessage(`OpenRouter подключен · ${result.model === 'auto' ? 'Auto' : 'ручной режим'}`); notify('✓ AI подключён'); } catch (error) { setAiState('error'); setAiMessage(error.message); }
  };
  return <><header className="page-header"><div><span className="eyebrow">Персонализация</span><h1>Настройки</h1><p>Цели, синхронизация и AI</p></div></header>
    <section className="card profile-card"><div className="section-title"><div><span className="eyebrow">Профиль</span><h2>О вас</h2></div><div className="round-icon"><Icon name="settings"/></div></div><form className="form-stack" onSubmit={saveProfile}><label><span>Имя пользователя</span><input value={profileName} onChange={(event) => setProfileName(event.target.value)} placeholder="Как к вам обращаться" autoComplete="name"/></label><div className="profile-facts"><div><span>Текущий вес</span><strong>{currentWeight ? currentWeight + ' кг' : 'Пока не указан'}</strong></div><div><span>Дневной лимит</span><strong>{form ? form.calorie_goal + ' ккал' : '—'}</strong></div></div><p className="form-help">Цель и дневной лимит изменяются ниже. Вес можно добавить во вкладке «Прогресс».</p><button className="secondary-button" disabled={profileState === 'saving'}>{profileState === 'saving' ? 'Сохраняем…' : 'Сохранить профиль'}</button></form></section>
    <section className="card sync-card"><div className="section-title"><div><span className="eyebrow">Синхронизация</span><h2>{cloudEnabled ? 'Облачный аккаунт' : 'Локальный режим'}</h2></div><span className={`sync-status ${cloudEnabled ? 'online' : ''}`}>{cloudEnabled ? 'Включена' : 'Не настроена'}</span></div><p>{cloudEnabled ? account?.email : 'Добавьте Supabase-конфигурацию, чтобы записи синхронизировались между телефоном и компьютером.'}</p><div className="settings-actions">{canInstall && <button className="primary-button" onClick={onInstall}>Установить приложение</button>}{cloudEnabled && <button className="secondary-button" onClick={onSignOut}>Выйти из аккаунта</button>}</div></section>
    <section className="card settings-card"><div className="section-title"><div><span className="eyebrow">Дневные цели</span><h2>Калории и БЖУ</h2></div><div className="round-icon"><Icon name="settings"/></div></div><form className="form-stack" onSubmit={save}><label><span>Дневная норма калорий</span><div className="unit-input"><input required min="1" type="number" value={form.calorie_goal} onChange={set('calorie_goal')}/><b>ккал</b></div></label><div className="form-grid three"><label><span>Белки</span><div className="unit-input"><input required min="0" type="number" value={form.protein_goal} onChange={set('protein_goal')}/><b>г</b></div></label><label><span>Жиры</span><div className="unit-input"><input required min="0" type="number" value={form.fat_goal} onChange={set('fat_goal')}/><b>г</b></div></label><label><span>Углеводы</span><div className="unit-input"><input required min="0" type="number" value={form.carbs_goal} onChange={set('carbs_goal')}/><b>г</b></div></label></div><button className="primary-button"><Icon name="check"/>Сохранить цели</button></form></section>
    <section className="card ai-settings-card"><div className="section-title"><div><span className="eyebrow">AI анализ еды</span><h2>Текст или фото → черновик</h2></div><div className="ai-icon"><Icon name="spark" size={24}/></div></div><div className="form-stack"><div className="provider-fixed"><span>Провайдер</span><strong>OpenRouter</strong></div><label><span>API ключ OpenRouter</span><input type="password" autoComplete="off" value={aiForm.api_key} onChange={setAi('api_key')} placeholder={aiForm.has_key ? 'Ключ сохранён — оставьте пустым, чтобы не менять' : 'Вставьте ключ OpenRouter'}/></label><ModelSelector value={aiForm.model} catalog={modelCatalog} onChange={selectModel}/><div className="ai-hint"><strong>{openRouter.hint}</strong><a href={openRouter.link} target="_blank" rel="noreferrer">{openRouter.linkLabel} ↗</a></div><div className="ai-settings-actions"><button className="secondary-button" onClick={saveAiSettings} disabled={aiState === 'saving'}>{aiState === 'saving' ? 'Сохраняем…' : 'Сохранить настройки'}</button><button className="primary-button ai-test-button" onClick={() => setConfirmTest(true)} disabled={aiState === 'checking'}><Icon name={aiState === 'checking' ? 'spark' : 'check'}/>{aiState === 'checking' ? 'Проверяем…' : 'Проверить подключение'}</button></div>{aiState !== 'idle' && <div className={`ai-result ${aiState}`}><span>{aiState === 'success' ? '✅' : '❌'}</span>{aiMessage}</div>}</div></section>
    <section className="about-block"><strong>FOODCAI</strong><span className="about-tagline">AI-powered Nutrition Tracker</span><span>AI не сохраняет результат автоматически — только после вашего подтверждения</span></section>
    {confirmTest && <Modal title="Проверить подключение" onClose={() => setConfirmTest(false)}><div className="test-confirm"><div className="coach-icon"><Icon name="spark" size={19}/></div><p>Будет отправлен 1 тестовый запрос к выбранной модели.</p><strong>Примерная стоимость: 1 запрос.</strong><span>Продолжить?</span><div><button className="secondary-button" onClick={() => setConfirmTest(false)}>Отмена</button><button className="primary-button" onClick={testAi}>Проверить</button></div></div></Modal>}
  </>;
}



