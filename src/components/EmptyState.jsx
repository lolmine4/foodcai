import React from 'react';
import Icon from './Icon';

export default function EmptyState({ icon = 'food', title, hint, action }) {
  return <div className="brand-empty">
    <div className="brand-empty-mark"><Icon name={icon} size={22}/></div>
    <strong>{title}</strong>
    {hint && <p>{hint}</p>}
    {action}
  </div>;
}
