import React from 'react';
import Icon from './Icon';

export default function ModelSelector({ value, catalog, onChange }) {
  const automatic = { id: 'auto', label: 'Auto (Recommended)', description: 'Быстрая модель и fallback отдельно для Vision и AI Coach' };
  const renderChoice = (model) => <button type="button" key={model.id} className={value === model.id ? 'selected' : ''} onClick={() => onChange(model.id)}><span className="model-radio">{value === model.id && <Icon name="check" size={13}/>}</span><span><strong>{model.recommended ? '★ ' : ''}{model.label}</strong><small>{model.description}{model.recommended ? ' · рекомендуется' : ''}</small></span></button>;
  return <div className="model-selector">
    <div className="model-selector-title"><span>Модель</span><small>ID моделей скрыты — можно изменить в любой момент</small></div>
    <div className="model-options">{renderChoice(automatic)}<span className="model-group-label">Vision</span>{catalog.curated.filter((model) => model.group === 'vision').map(renderChoice)}<span className="model-group-label">Text</span>{catalog.curated.filter((model) => model.group === 'text').map(renderChoice)}</div>
  </div>;
}
