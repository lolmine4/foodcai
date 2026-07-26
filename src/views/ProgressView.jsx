import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import Icon from '../components/Icon';
import WeightChart from '../components/WeightChart';
import LoadingState from '../components/LoadingState';
import { formatDate, today } from '../utils';

export default function ProgressView({ notify }) {
  const [entries, setEntries] = useState([]);
  const [weekly, setWeekly] = useState(null);
  const [coachLoading, setCoachLoading] = useState(true);
  const [form, setForm] = useState({ entry_date: today(), weight: '', comment: '' });
  const alive = useRef(true);
  const load = () => api.weights().then((rows) => { if (alive.current) setEntries(rows); }).catch((error) => { if (alive.current) notify(error.message, true); });
  useEffect(() => {
    alive.current = true;
    load();
    api.coach('weekly')
      .then((result) => { if (alive.current) setWeekly(result); })
      .catch(() => { if (alive.current) setWeekly({ summary: 'Пока недостаточно данных для анализа.', metrics: null }); })
      .finally(() => { if (alive.current) setCoachLoading(false); });
    return () => { alive.current = false; };
  }, []);
  const submit = async (event) => { event.preventDefault(); try { await api.createWeight(form); setForm({ entry_date: today(), weight: '', comment: '' }); await load(); const result = await api.coach('weekly', 'weight').catch(() => null); if (result) setWeekly(result); notify('✓ Вес записан'); } catch (error) { notify(error.message, true); } };
  const remove = async (id) => { if (!confirm('Удалить запись веса?')) return; try { await api.deleteWeight(id); await load(); notify('✓ Запись удалена'); } catch (error) { notify(error.message, true); } };
  const latest = entries.at(-1), first = entries[0];
  const change = latest && first ? Number(latest.weight) - Number(first.weight) : null;
  const lastDate = latest ? formatDate(latest.entry_date) : 'Нет данных';
  return <><header className="page-header"><div><span className="eyebrow">Путь к цели</span><h1>Прогресс</h1><p>Следите за изменениями без лишнего давления</p></div></header>
    <section className="progress-overview">
      <div className="progress-primary card"><span className="metric-label">Текущий вес</span><strong>{latest ? latest.weight : '—'} <small>{latest ? 'кг' : ''}</small></strong><p>{latest ? `Последнее измерение · ${lastDate}` : 'Добавьте первое измерение ниже'}</p></div>
      <div className="progress-metrics">
        <div className="progress-metric card"><span className="metric-label">Общее изменение</span><strong className={change !== null && change <= 0 ? 'good' : ''}>{change === null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(1)} кг`}</strong><small>с первой записи</small></div>
        <div className="progress-metric card"><span className="metric-label">Измерений</span><strong>{entries.length}</strong><small>{entries.length ? 'в журнале' : 'пока нет'}</small></div>
      </div>
    </section>
    <section className="weekly-coach card">
      <div className="section-title"><div><span className="eyebrow">AI Coach</span><h2>Итоги недели</h2></div><div className="coach-icon"><Icon name="spark" size={19}/></div></div>
      {coachLoading ? <LoadingState title="Анализируем неделю" hint="Считаем средние значения и динамику."/> : <>
        {weekly?.metrics && <div className="weekly-metrics"><div><span>Калории</span><strong>{weekly.metrics.average_calories}</strong><small>ккал / день</small></div><div><span>Белки</span><strong>{weekly.metrics.average_protein}</strong><small>г / день</small></div><div><span>Жиры</span><strong>{weekly.metrics.average_fat}</strong><small>г / день</small></div><div><span>Углеводы</span><strong>{weekly.metrics.average_carbs}</strong><small>г / день</small></div></div>}
        <div className="weekly-summary"><p>{weekly?.summary || 'Пока недостаточно данных для анализа.'}</p>{weekly?.metrics && <span>{weekly.metrics.filled_days} из 7 дней заполнено{weekly.metrics.weight_change !== null ? ` · вес ${weekly.metrics.weight_change > 0 ? '+' : ''}${weekly.metrics.weight_change} кг` : ''}</span>}</div>
      </>}
    </section>
    <section className="card chart-card"><div className="section-title"><div><span className="eyebrow">Динамика</span><h2>График веса</h2></div></div><WeightChart entries={entries}/></section>
    <section className="card weight-form-card"><div className="section-title"><div><span className="eyebrow">Новая точка</span><h2>Записать вес</h2></div><div className="round-icon"><Icon name="scale"/></div></div><form className="form-stack quick-weight-form" onSubmit={submit}><div className="form-grid two"><label><span>Дата</span><input required type="date" value={form.entry_date} onChange={(e) => setForm({...form,entry_date:e.target.value})}/></label><label><span>Вес, кг</span><input className="weight-input" required min="1" max="500" step="0.1" type="number" value={form.weight} onChange={(e) => setForm({...form,weight:e.target.value})} placeholder="82.4"/></label></div><label><span>Комментарий</span><input value={form.comment} onChange={(e) => setForm({...form,comment:e.target.value})} placeholder="Необязательно"/></label><button className="primary-button"><Icon name="plus"/>Записать вес</button></form></section>
    {!!entries.length && <section className="card weight-history"><div className="section-title"><div><span className="eyebrow">Журнал</span><h2>Последние записи</h2></div></div>{[...entries].reverse().map((item) => <div className="weight-row" key={item.id}><div className="weight-dot"/><div><strong>{item.weight} кг</strong><span>{formatDate(item.entry_date)}{item.comment ? ` · ${item.comment}` : ''}</span></div><button className="icon-button" aria-label="Удалить запись веса" onClick={() => remove(item.id)}><Icon name="trash" size={17}/></button></div>)}</section>}
  </>;
}
