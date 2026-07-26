import React from 'react';
import Icon from '../components/Icon';
import FoodPhoto from '../components/FoodPhoto';
import ProgressBar from '../components/ProgressBar';
import QuickEntry from '../components/QuickEntry';
import DateNavigator from '../components/DateNavigator';
import LoadingState from '../components/LoadingState';
import EmptyState from '../components/EmptyState';
import { clamp, formatDate, mealLabels, round, today } from '../utils';

function Macro({ label, value, goal, color }) {
  return <div className="macro-row"><div className="macro-meta"><span><i style={{ background: color }}/>{label}</span><strong>{round(value)} <small>/ {round(goal)} г</small></strong></div><ProgressBar value={value} goal={goal} color={color}/></div>;
}

export default function TodayView({ data, date, coachAdvice, onDate, onAdd, onEdit, onDelete, onQuickAdd, onPhoto, quickBusy, photoError, onRetryPhoto }) {
  if (!data) return <div className="view-loading"><LoadingState title="Открываем дневник" hint="Собираем записи за день."/></div>;
  const { settings, totals, foods, stats } = data;
  const progress = clamp(totals.calories / settings.calorie_goal * 100);
  const remaining = Math.max(0, settings.calorie_goal - totals.calories);
  const groups = ['breakfast', 'lunch', 'dinner', 'snack'];
  return <>
    <header className="page-header hero-header"><div><span className="eyebrow">Мой дневник</span><h1>{date === today() ? 'Сегодня' : formatDate(date)}</h1><p>{formatDate(date, true)}</p></div><DateNavigator value={date} onChange={onDate}/></header>
    <QuickEntry onQuickAdd={onQuickAdd} onPhoto={onPhoto} onAdd={onAdd} busy={quickBusy}/>
    {quickBusy && <section className="card analyzing-card"><LoadingState title="Анализируем ваш приём пищи" hint="Обычно занимает несколько секунд."/></section>}
    {photoError && <section className="photo-analysis-error card"><Icon name="camera" size={22}/><div><strong>Не удалось определить еду</strong><p>Попробуйте другое фото или повторите анализ.</p></div><button className="secondary-button" onClick={onRetryPhoto} disabled={quickBusy}>Повторить анализ</button></section>}
    {coachAdvice && <aside className="coach-advice card"><div className="coach-icon"><Icon name="spark" size={19}/></div><div><span className="eyebrow">AI Совет</span><p>{coachAdvice}</p></div></aside>}
    <section className="daily-insights">
      <div><span>Вес</span><strong>{stats?.latest_weight ? `${stats.latest_weight.weight} кг` : '—'}</strong></div>
      <div><span>Серия</span><strong>{stats?.streak || 0} дн.</strong></div>
      <div><span>Среднее 7 дней</span><strong>{round(stats?.average_calories_7d)} ккал</strong></div>
    </section>
    <section className="calorie-card card"><div className="ring" style={{ '--progress': `${progress * 3.6}deg` }}><div><strong>{round(totals.calories)}</strong><span>из {round(settings.calorie_goal)}</span></div></div><div className="calorie-copy"><span className="eyebrow">Дневная цель</span><h2>{round(remaining)} <small>ккал осталось</small></h2><p>{progress >= 100 ? 'Цель достигнута — отличный контроль!' : `Выполнено ${round(progress)}% дневного плана`}</p><ProgressBar value={totals.calories} goal={settings.calorie_goal}/></div></section>
    <section className="card macros-card"><div className="section-title"><div><span className="eyebrow">Баланс дня</span><h2>Белки, жиры, углеводы</h2></div></div><Macro label="Белки" value={totals.protein} goal={settings.protein_goal} color="#b8f34a"/><Macro label="Жиры" value={totals.fat} goal={settings.fat_goal} color="#ffbc5b"/><Macro label="Углеводы" value={totals.carbs} goal={settings.carbs_goal} color="#72b7ff"/></section>
    <div className="section-title meals-title"><div><span className="eyebrow">Рацион</span><h2>Приёмы пищи</h2></div></div>
    <div className="meal-list">{groups.map((group) => {
      const items = foods.filter((food) => food.meal_type === group);
      const calories = items.reduce((sum, item) => sum + Number(item.calories), 0);
      return <section className="meal-card card" key={group}><div className="meal-heading"><div className={`meal-icon ${group}`}><span>{group === 'breakfast' ? '☀' : group === 'lunch' ? '◐' : group === 'dinner' ? '☾' : '◆'}</span></div><div><h3>{mealLabels[group]}</h3><p>{items.length ? `${round(calories)} ккал · ${items.length} записей` : 'Пока ничего не добавлено'}</p></div></div>
        {items.map((food) => <article className="food-row" key={food.id}>{food.photo ? <FoodPhoto src={food.photo} alt={food.name}/> : <div className="food-placeholder"><Icon name="food" size={20}/></div>}<div className="food-info"><strong>{food.name}</strong><span>{round(food.weight)} г · Б {round(food.protein)} · Ж {round(food.fat)} · У {round(food.carbs)}</span></div><div className="food-kcal"><strong>{round(food.calories)}</strong><span>ккал</span></div><div className="row-actions"><button aria-label="Редактировать" onClick={() => onEdit(food)}><Icon name="edit" size={17}/></button><button aria-label="Удалить" onClick={() => onDelete(food)}><Icon name="trash" size={17}/></button></div></article>)}
        {!items.length && <div className="empty-meal-static"><Icon name="food" size={18}/><span>Пока нет записей</span><button type="button" onClick={onAdd}>Добавить</button></div>}
      </section>;
    })}</div>
  </>;
}
