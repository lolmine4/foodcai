import React from 'react';
import Icon from './Icon';

export default function LoadingState({ title, hint, icon = 'spark', variant = '', wordmark = false }) {
  return <div className={`brand-loading ${variant}`.trim()} role="status" aria-live="polite">
    <div className="brand-loading-mark"><Icon name={icon} size={24}/></div>
    {wordmark && <span className="brand-wordmark">FOODCAI<i>AI-powered Nutrition Tracker</i></span>}
    <strong>{title}</strong>
    {hint && <span>{hint}</span>}
    <div className="brand-loading-bar"><i/></div>
  </div>;
}
