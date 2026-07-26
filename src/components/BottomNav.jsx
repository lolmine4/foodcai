import React from 'react';
import Icon from './Icon';
const items = [['today','home','Сегодня'],['history','history','История'],['progress','chart','Прогресс'],['settings','settings','Настройки']];
export default function BottomNav({ active, onChange }) {
  return <nav className="bottom-nav">{items.map(([id, icon, label]) => <button key={id} className={active === id ? 'active' : ''} onClick={() => onChange(id)}><Icon name={icon}/><span>{label}</span></button>)}</nav>;
}
