import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import BottomNav from './components/BottomNav';
import AuthGate from './components/AuthGate';
import PasswordReset from './components/PasswordReset';
import FoodForm from './components/FoodForm';
import LoadingState from './components/LoadingState';
import Modal from './components/Modal';
import HistoryView from './views/HistoryView';
import ProgressView from './views/ProgressView';
import SettingsView from './views/SettingsView';
import TodayView from './views/TodayView';
import { currentMealType, resizeImage, today } from './utils';
import { authLinkType, cloudEnabled, supabase } from './supabase';

export default function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!cloudEnabled);
  const [tab, setTab] = useState('today');
  const [date, setDate] = useState(today());
  const [dashboard, setDashboard] = useState(null);
  const [coachAdvice, setCoachAdvice] = useState(null);
  const [foodModal, setFoodModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [quickBusy, setQuickBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState(null);
  const [photoError, setPhotoError] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [recovery, setRecovery] = useState(false);
  const toastTimer = useRef(0);
  const notify = useCallback((message, error = false) => {
    setToast({ message, error });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  useEffect(() => {
    if (!cloudEnabled) return undefined;
    // A recovery link signs the user in, so without this flag the dashboard
    // would render and the password would never actually get changed.
    if (authLinkType === 'recovery') setRecovery(true);
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') setRecovery(false);
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const handler = (event) => { event.preventDefault(); setInstallPrompt(event); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);
  // Guarded so a slow response for a previous date cannot overwrite the day the
  // user has already navigated to.
  useEffect(() => {
    if (cloudEnabled && !session) return undefined;
    let active = true;
    api.dashboard(date)
      .then((result) => { if (active) setDashboard(result); })
      .catch((error) => { if (active) notify(error.message, true); });
    return () => { active = false; };
  }, [date, notify, session, refreshKey]);
  useEffect(() => {
    if (cloudEnabled && !session) return;
    let active = true;
    api.coach('daily').then((result) => { if (active) setCoachAdvice(result.advice || null); }).catch(() => {});
    return () => { active = false; };
  }, [session]);

  const saveFood = async (form) => {
    setSaving(true);
    try {
      if (foodModal?.id) await api.updateFood(foodModal.id, form); else await api.createFood(form);
      setFoodModal(null);
      setDate(form.entry_date);
      setRefreshKey((value) => value + 1);
      notify(foodModal?.id ? '✓ Запись обновлена' : '✓ Еда добавлена');
    } catch (error) { notify(error.message, true); } finally { setSaving(false); }
  };
  const deleteFood = async (food) => {
    if (!confirm(`Удалить «${food.name}»?`)) return;
    try { await api.deleteFood(food.id); setRefreshKey((value) => value + 1); notify('✓ Запись удалена'); } catch (error) { notify(error.message, true); }
  };
  const analyzeText = async (text) => {
    setQuickBusy(true);
    try {
      const estimate = await api.analyzeFoodText({ text });
      setFoodModal({ ...estimate, entry_date: date, meal_type: currentMealType(), textEstimate: true });
      notify('✓ Черновик готов');
      return true;
    } catch (error) {
      const message = error.message === 'NOT_FOOD' ? 'Не удалось определить еду. Попробуйте описать её иначе.' : error.message;
      notify(message, true);
      return false;
    } finally { setQuickBusy(false); }
  };
  const analyzePhoto = async (file) => {
    if (!file) return;
    setPhotoError(null);
    setQuickBusy(true);
    try {
      const photo = await resizeImage(file);
      const estimate = await api.analyzeFoodPhoto({ photo, file_name: file.name });
      setPhotoError(null);
      setFoodModal({ ...estimate, entry_date: date, meal_type: currentMealType(), photo, photoEstimate: true });
      notify('✓ Фото распознано');
    } catch (error) {
      const message = error.message === 'NOT_FOOD' ? '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u043e\u043f\u0440\u0435\u0434\u0435\u043b\u0438\u0442\u044c \u0435\u0434\u0443. \u041f\u043e\u043f\u0440\u043e\u0431\u0443\u0439\u0442\u0435 \u0434\u0440\u0443\u0433\u043e\u0435 \u0444\u043e\u0442\u043e.' : /AI|API|credit|max_tokens|quota/i.test(error.message) ? `AI \u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f\u0435\u043d: ${error.message}` : error.message;
      if (error.message === 'NOT_FOOD') setPhotoError({ message, file });
      notify(message, true);
    } finally { setQuickBusy(false); }
  };
  const refineAnalysis = async (payload) => {
    setQuickBusy(true);
    try {
      const estimate = await api.refineFoodAnalysis(payload);
      notify('✓ Анализ обновлён');
      return estimate;
    } catch (error) { notify(error.message, true); return null; }
    finally { setQuickBusy(false); }
  };
  const addAnalyzedProduct = async (text) => {
    setQuickBusy(true);
    try {
      try {
        const local = await api.parseFood(text);
        if (local.foods?.length) return local.foods.map((food, index) => ({ ...food, id: `local-${Date.now()}-${index}`, confidence: 100, quantity: 1, servings: 1, brand: '', preparation: 'Из локальной базы' }));
      } catch {}
      const estimate = await api.analyzeFoodText({ text });
      return estimate.items || [estimate];
    } catch (error) { notify(error.message, true); return []; }
    finally { setQuickBusy(false); }
  };
  const openDay = (selectedDate) => { setDate(selectedDate); setTab('today'); };
  const installApp = async () => { if (!installPrompt) return; await installPrompt.prompt(); setInstallPrompt(null); };

  if (!authReady) return <div className="auth-loading"><LoadingState wordmark title="Подключаем аккаунт" hint="Обычно занимает пару секунд."/></div>;
  // Recovery is checked before the session gate: the link already created a
  // session, so the new password must be set before anything else is reachable.
  if (cloudEnabled && recovery && session) return <PasswordReset
    onDone={() => { setRecovery(false); setRefreshKey((value) => value + 1); notify('✓ Пароль обновлён'); }}
    onCancel={async () => { setRecovery(false); await supabase.auth.signOut(); }}/>;
  if (cloudEnabled && !session) return <AuthGate/>;

  return <div className="app-shell"><main className="app-main">
    {tab === 'today' && <TodayView data={dashboard} date={date} coachAdvice={date === today() ? coachAdvice : null} onDate={setDate} onAdd={() => setFoodModal({})} onEdit={setFoodModal} onDelete={deleteFood} onQuickAdd={analyzeText} onPhoto={analyzePhoto} quickBusy={quickBusy} photoError={photoError} onRetryPhoto={() => photoError?.file && analyzePhoto(photoError.file)}/>} 
    {tab === 'history' && <HistoryView refreshKey={refreshKey} onOpen={openDay} notify={notify}/>} 
    {tab === 'progress' && <ProgressView notify={notify}/>} 
    {tab === 'settings' && <SettingsView notify={notify} onSaved={() => setRefreshKey((value) => value + 1)} account={session?.user} cloudEnabled={cloudEnabled} onSignOut={() => supabase?.auth.signOut()} canInstall={Boolean(installPrompt)} onInstall={installApp}/>} 
  </main><BottomNav active={tab} onChange={setTab}/>
    {foodModal && <Modal title={foodModal.id ? 'Редактировать еду' : foodModal.photoEstimate ? 'Проверить фото' : foodModal.textEstimate ? 'Проверить расчёт AI' : 'Добавить еду'} onClose={() => setFoodModal(null)}><FoodForm date={date} initial={foodModal.id || foodModal.photoEstimate || foodModal.textEstimate ? foodModal : null} onSubmit={saveFood} saving={saving} onAnalyzeText={analyzeText} onAnalyzePhoto={analyzePhoto} onRefine={refineAnalysis} onAddProduct={addAnalyzedProduct} analyzing={quickBusy}/></Modal>}
    {toast && <div className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'} aria-live="polite">{toast.message}</div>}
  </div>;
}


