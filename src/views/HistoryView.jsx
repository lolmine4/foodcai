import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import Icon from '../components/Icon';
import FoodPhoto from '../components/FoodPhoto';
import ProgressBar from '../components/ProgressBar';
import LoadingState from '../components/LoadingState';
import EmptyState from '../components/EmptyState';
import { formatDate, mealLabels, round, today } from '../utils';

const filters = [['all','Все'],['breakfast','Завтрак'],['lunch','Обед'],['dinner','Ужин'],['snack','Перекус']];
const monthTitle = (value) => new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(new Date(`${value}-01T12:00:00`));

function shiftMonth(value, amount) {
  const [year, month] = value.split('-').map(Number);
  const date = new Date(year, month - 1 + amount, 1, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function calendarDays(month) {
  const [year, value] = month.split('-').map(Number);
  const firstWeekday = (new Date(year, value - 1, 1).getDay() + 6) % 7;
  const count = new Date(year, value, 0).getDate();
  return [...Array(firstWeekday).fill(null), ...Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`)];
}

export default function HistoryView({ refreshKey, onOpen, notify }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(today());
  const [month, setMonth] = useState(today().slice(0, 7));
  const [day, setDay] = useState(null);
  const [filter, setFilter] = useState('all');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api.days().then((result) => { if (active) setData(result); })
      .catch((requestError) => { if (!active) return; setError(requestError.message); notify?.(requestError.message, true); });
    return () => { active = false; };
  }, [refreshKey]);
  // Guarded: clicking through dates quickly starts overlapping requests, and an
  // earlier response must not overwrite the day the user is now looking at.
  useEffect(() => {
    let active = true;
    setFilter('all');
    api.dashboard(selected).then((result) => { if (active) setDay(result); })
      .catch((requestError) => { if (!active) return; setError(requestError.message); notify?.(requestError.message, true); });
    return () => { active = false; };
  }, [selected, refreshKey]);
  const totalsByDate = useMemo(() => new Map((data?.days || []).map((item) => [item.entry_date, item])), [data]);
  const foods = day?.foods.filter((food) => filter === 'all' || food.meal_type === filter) || [];
  const selectDate = (date) => { if (!date) return; setSelected(date); };

  if (error && !day) return <div className="card empty-state"><Icon name="history" size={28}/><h2>Не удалось загрузить историю</h2><p>{error}</p></div>;
  if (!data && !day) return <div className="view-loading"><LoadingState icon="history" title="Загружаем историю" hint="Собираем записи по дням."/></div>;
  return <><header className="page-header"><div><span className="eyebrow">Все записи</span><h1>История питания</h1><p>Выберите день и проверьте рацион</p></div></header>
    <section className="calendar-card card"><div className="calendar-head"><button className="icon-button calendar-prev" onClick={() => setMonth(shiftMonth(month, -1))}><Icon name="chevron"/></button><strong>{monthTitle(month)}</strong><button className="icon-button" onClick={() => setMonth(shiftMonth(month, 1))}><Icon name="chevron"/></button></div><div className="weekdays">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((item) => <span key={item}>{item}</span>)}</div><div className="calendar-grid">{calendarDays(month).map((date, index) => {
      const summary = date ? totalsByDate.get(date) : null;
      return date ? <button key={date} className={`${date === selected ? 'selected' : ''} ${date === today() ? 'today' : ''}`} onClick={() => selectDate(date)}><strong>{Number(date.slice(-2))}</strong>{summary && <span>{round(summary.calories)}</span>}</button> : <i key={`blank-${index}`}/>;
    })}</div></section>
    <section className="selected-day card"><div className="selected-day-head"><div><span className="eyebrow">Итог дня</span><h2>{formatDate(selected)}</h2></div><button className="compact-button" onClick={() => onOpen(selected)}>Открыть день</button></div>
      <div className="day-total"><strong>{round(day?.totals.calories)}</strong><span>/ {round(day?.settings.calorie_goal)} ккал</span></div><ProgressBar value={day?.totals.calories || 0} goal={day?.settings.calorie_goal || 1}/><div className="history-macros"><span>Б {round(day?.totals.protein)} г</span><span>Ж {round(day?.totals.fat)} г</span><span>У {round(day?.totals.carbs)} г</span></div>
      <div className="meal-filters">{filters.map(([id,label]) => <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{label}</button>)}</div>
      <div className="history-foods">{foods.map((food) => <div className="history-food-row" key={food.id}>{food.photo ? <FoodPhoto src={food.photo} alt={food.name}/> : <div><Icon name="food" size={18}/></div>}<span><strong>{food.name}</strong><small>{mealLabels[food.meal_type]} · {round(food.weight)} г</small></span><b>{round(food.calories)} ккал</b></div>)}{!foods.length && <EmptyState icon="food" title={filter === 'all' ? 'В этот день записей нет' : 'Нет записей в этой категории'} hint={filter === 'all' ? 'Откройте день и добавьте первый приём пищи.' : 'Попробуйте другой приём пищи.'} action={filter === 'all' ? <button type="button" className="secondary-button" onClick={() => onOpen(selected)}>Открыть день</button> : null}/>}</div>
    </section>
  </>;
}
