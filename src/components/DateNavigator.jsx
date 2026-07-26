import React, { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import { today } from '../utils';

const weekDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const pad = (value) => String(value).padStart(2, '0');

function shiftDate(value, amount) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shiftMonth(value, amount) {
  const [year, month] = value.split('-').map(Number);
  const date = new Date(year, month - 1 + amount, 1, 12);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function daysForMonth(value) {
  const [year, month] = value.split('-').map(Number);
  const offset = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const count = new Date(year, month, 0).getDate();
  return [...Array(offset).fill(null), ...Array.from({ length: count }, (_, index) => `${value}-${pad(index + 1)}`)];
}

const monthTitle = (value) => new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(new Date(`${value}-01T12:00:00`));
const dateTitle = (value) => value === today() ? 'Сегодня' : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(`${value}T12:00:00`));

export default function DateNavigator({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));
  const root = useRef(null);

  useEffect(() => { setMonth(value.slice(0, 7)); }, [value]);
  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    const closeEscape = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', closeEscape); };
  }, [open]);

  const select = (date) => { onChange(date); setOpen(false); };
  return <div className={`date-navigator ${open ? 'open' : ''}`} ref={root}>
    <div className="date-nav-controls">
      <button type="button" className="date-arrow previous" aria-label="Предыдущий день" onClick={() => onChange(shiftDate(value, -1))}><Icon name="chevron" size={18}/></button>
      <button type="button" className="date-current" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((current) => !current)}><Icon name="calendar" size={17}/><span>{dateTitle(value)}</span></button>
      <button type="button" className="date-arrow" aria-label="Следующий день" onClick={() => onChange(shiftDate(value, 1))}><Icon name="chevron" size={18}/></button>
    </div>
    {open && <><button type="button" className="date-backdrop" aria-label="Закрыть календарь" onClick={() => setOpen(false)}/><div className="date-popover" role="dialog" aria-label="Выбор даты">
      <div className="date-popover-handle"/>
      <div className="date-calendar-head"><button type="button" className="date-arrow previous" aria-label="Предыдущий месяц" onClick={() => setMonth(shiftMonth(month, -1))}><Icon name="chevron" size={18}/></button><strong>{monthTitle(month)}</strong><button type="button" className="date-arrow" aria-label="Следующий месяц" onClick={() => setMonth(shiftMonth(month, 1))}><Icon name="chevron" size={18}/></button></div>
      <div className="date-weekdays">{weekDays.map((day) => <span key={day}>{day}</span>)}</div>
      <div className="date-grid">{daysForMonth(month).map((date, index) => date ? <button type="button" key={date} className={`${date === value ? 'selected' : ''} ${date === today() ? 'today' : ''}`} aria-current={date === value ? 'date' : undefined} onClick={() => select(date)}>{Number(date.slice(-2))}</button> : <i key={`empty-${index}`}/>)}</div>
      <button type="button" className="date-today" onClick={() => select(today())}>Перейти к сегодняшнему дню</button>
    </div></>}
  </div>;
}
