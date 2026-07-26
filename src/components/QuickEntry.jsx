import React, { useRef, useState } from 'react';
import Icon from './Icon';

export default function QuickEntry({ onQuickAdd, onPhoto, onAdd, busy }) {
  const [text, setText] = useState('');
  const photoInput = useRef(null);
  const hasText = Boolean(text.trim());
  const submit = async (event) => {
    event.preventDefault();
    if (!hasText) return;
    const analyzed = await onQuickAdd(text.trim());
    if (analyzed) setText('');
  };
  return <form className="quick-entry card" onSubmit={submit} aria-busy={busy}>
    <div className="quick-input-wrap"><Icon name="spark" size={20}/><input value={text} onChange={(event) => setText(event.target.value)} placeholder="Что съели? Например: курица 200 г, рис 150 г" aria-label="Что съели?"/></div>
    <button className="quick-submit" disabled={busy || !hasText}><Icon name="spark"/><span>{busy ? 'Анализируем…' : 'Рассчитать'}</span></button>
    <button type="button" className="photo-action" onClick={() => photoInput.current?.click()} disabled={busy}><Icon name="camera"/><span>Фото еды</span></button>
    <input ref={photoInput} className="hidden-file" type="file" accept="image/*" capture="environment" onChange={(event) => { const file = event.target.files[0]; event.target.value = ''; if (file) onPhoto(file); }}/>
    <div className="quick-entry-meta"><span>{busy ? 'AI анализирует еду…' : 'Результат можно изменить перед сохранением'}</span><button type="button" onClick={onAdd} disabled={busy}><Icon name="edit" size={15}/>Ввести вручную</button></div>
  </form>;
}
