import React, { useEffect, useMemo, useState } from 'react';
import Icon from './Icon';
import FoodPhoto from './FoodPhoto';
import Modal from './Modal';
import { resizeImage } from '../utils';

const blank = (date) => ({ entry_date: date, name: '', meal_type: 'breakfast', weight: '', calories: '', protein: '', fat: '', carbs: '', photo: null });
const macroKeys = ['calories', 'protein', 'fat', 'carbs'];
const number = (value) => Math.max(0, Number(value) || 0);
const rounded = (value) => Number(number(value).toFixed(1));

const normalizeItems = (items = []) => items.map((item, index) => {
  const weight = number(item.weight ?? item.grams);
  return {
    id: item.id || `item-${Date.now()}-${index}`,
    name: item.name || `Продукт ${index + 1}`,
    weight, quantity: number(item.quantity) || 1, servings: number(item.servings) || 1,
    brand: item.brand || '', preparation: item.preparation || '', confidence: Math.min(100, number(item.confidence)),
    ...Object.fromEntries(macroKeys.map((key) => [key, number(item[key])])),
    per100: item.per100 || Object.fromEntries(macroKeys.map((key) => [key, weight ? number(item[key]) / weight * 100 : 0])),
  };
});

const normalizedText = (value) => String(value || '').toLowerCase().replace(/\u0451/g, '\u0435');
const countWords = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  '\u043e\u0434\u0438\u043d': 1, '\u043e\u0434\u043d\u0430': 1, '\u0434\u0432\u0430': 2, '\u0434\u0432\u0435': 2,
  '\u0442\u0440\u0438': 3, '\u0447\u0435\u0442\u044b\u0440\u0435': 4, '\u043f\u044f\u0442\u044c': 5,
};
const amountToken = '\\d+(?:[.,]\\d+)?|one|two|three|four|five|\u043e\u0434\u0438\u043d|\u043e\u0434\u043d\u0430|\u0434\u0432\u0430|\u0434\u0432\u0435|\u0442\u0440\u0438|\u0447\u0435\u0442\u044b\u0440\u0435|\u043f\u044f\u0442\u044c';
const synonymGroups = [
  ['oil', '\u043c\u0430\u0441\u043b'], ['cheese', '\u0441\u044b\u0440'], ['chicken', '\u043a\u0443\u0440\u0438\u0446'],
  ['turkey', '\u0438\u043d\u0434\u0435\u0439'], ['rice', '\u0440\u0438\u0441'], ['bread', '\u0445\u043b\u0435\u0431'],
];

const correctionNumber = (raw) => {
  const value = normalizedText(raw).trim();
  return Object.hasOwn(countWords, value) ? countWords[value] : number(value.replace(',', '.'));
};

const itemIndexesFor = (items, value) => {
  const text = normalizedText(value);
  return items.reduce((indexes, item, index) => {
    const name = normalizedText(item.name);
    const tokens = name.split(/[^\p{L}\p{N}]+/u).filter((token) => token.length >= 3);
    const wordMatch = name && text.includes(name) || tokens.some((token) => text.includes(token) || token.length > 4 && text.includes(token.slice(0, 4)));
    const synonymMatch = synonymGroups.some((group) => group.some((token) => name.includes(token)) && group.some((token) => text.includes(token)));
    if (wordMatch || synonymMatch) indexes.push(index);
    return indexes;
  }, []);
};

const countFor = (text, keywords) => {
  const before = text.match(new RegExp(`(${amountToken})\\s*(?:${keywords})`, 'i'));
  const after = text.match(new RegExp(`(?:${keywords})\\s*(?:is|are|=|:|\u044d\u0442\u043e)?\\s*(${amountToken})`, 'i'));
  return correctionNumber((before || after)?.[1]);
};

const scaledItem = (item, factor) => ({
  ...item,
  weight: rounded(number(item.weight) * factor),
  ...Object.fromEntries(macroKeys.map((key) => [key, rounded(number(item[key]) * factor)])),
  per100: { ...item.per100 },
});

const applyLocalCorrection = (form, comment) => {
  const text = normalizedText(comment);
  let items = normalizeItems(form.items || []);
  const targets = itemIndexesFor(items, text);
  const allIndexes = items.map((_, index) => index);
  const affected = targets.length ? targets : allIndexes;
  const removeIntent = /(?:^|\s)(?:remove|delete|without|\u0443\u0431\u0435\u0440\u0438|\u0443\u0434\u0430\u043b\u0438|\u0431\u0435\u0437)(?:\s|$)/i.test(text);

  if (removeIntent) {
    if (!targets.length) return { handled: true, error: '\u041d\u0435 \u043d\u0430\u0448\u0451\u043b \u0442\u0430\u043a\u043e\u0439 \u043f\u0440\u043e\u0434\u0443\u043a\u0442 \u0432 \u0442\u0435\u043a\u0443\u0449\u0435\u043c \u0430\u043d\u0430\u043b\u0438\u0437\u0435.' };
    items = items.filter((_, index) => !targets.includes(index));
    return { handled: true, form: { ...form, ...totalsFor(items), items }, label: '\u0423\u0434\u0430\u043b\u0451\u043d \u043f\u0440\u043e\u0434\u0443\u043a\u0442' };
  }

  let changed = false;
  const weightMatch = text.match(/(?:weight|\u0432\u0435\u0441)[^\d]*(\d+(?:[.,]\d+)?)\s*(?:g|gr|grams?|\u0433|\u0433\u0440|\u0433\u0440\u0430\u043c\u043c\u0430?|\u0433\u0440\u0430\u043c\u043c\u043e\u0432)?/i)
    || text.match(/^\s*(\d+(?:[.,]\d+)?)\s*(?:g|gr|grams?|\u0433|\u0433\u0440|\u0433\u0440\u0430\u043c\u043c\u0430?|\u0433\u0440\u0430\u043c\u043c\u043e\u0432)\s*$/i);
  if (weightMatch && affected.length) {
    const targetWeight = correctionNumber(weightMatch[1]);
    const currentWeight = affected.reduce((sum, index) => sum + number(items[index].weight), 0);
    if (targetWeight >= 0 && currentWeight > 0) {
      const factor = targetWeight / currentWeight;
      items = items.map((item, index) => affected.includes(index) ? scaledItem(item, factor) : item);
      changed = true;
    }
  }

  const servings = countFor(text, 'servings?|portions?|\u043f\u043e\u0440\u0446\u0438(?:\u044f|\u0438|\u0439|\u044e|\u044f\u0445)?');
  const quantity = countFor(text, 'quantity|count|\u043a\u043e\u043b\u0438\u0447\u0435\u0441\u0442\u0432[\u043e\u0430]?|\u0448\u0442\u0443\u043a[\u0438\u0430]?');
  const amountKey = servings > 0 ? 'servings' : quantity > 0 ? 'quantity' : null;
  const nextAmount = servings > 0 ? servings : quantity;
  if (amountKey && affected.length) {
    items = items.map((item, index) => {
      if (!affected.includes(index)) return item;
      const factor = nextAmount / (number(item[amountKey]) || 1);
      return { ...scaledItem(item, factor), [amountKey]: nextAmount };
    });
    changed = true;
  }

  const macroPatterns = {
    calories: [/(?:calories?|kcal|\u043a\u043a\u0430\u043b|\u043a\u0430\u043b\u043e\u0440\u0438)[^\d]*(\d+(?:[.,]\d+)?)/i, /(\d+(?:[.,]\d+)?)\s*(?:kcal|\u043a\u043a\u0430\u043b)/i],
    protein: [/(?:protein|\u0431\u0435\u043b\u043a)[^\d]*(\d+(?:[.,]\d+)?)/i],
    fat: [/(?:fat|\u0436\u0438\u0440)[^\d]*(\d+(?:[.,]\d+)?)/i],
    carbs: [/(?:carbs?|carbohydrates?|\u0443\u0433\u043b\u0435\u0432\u043e\u0434)[^\d]*(\d+(?:[.,]\d+)?)/i],
  };
  for (const key of macroKeys) {
    const match = macroPatterns[key].map((pattern) => text.match(pattern)).find(Boolean);
    if (!match || !affected.length) continue;
    const targetValue = correctionNumber(match[1]);
    const currentValue = affected.reduce((sum, index) => sum + number(items[index][key]), 0);
    items = items.map((item, index) => {
      if (!affected.includes(index)) return item;
      const value = currentValue > 0 ? number(item[key]) * targetValue / currentValue : index === affected[0] ? targetValue : 0;
      return { ...item, [key]: rounded(value), per100: { ...item.per100, [key]: item.weight ? value / number(item.weight) * 100 : 0 } };
    });
    changed = true;
  }

  if (changed) return { handled: true, form: { ...form, ...totalsFor(items), items }, label: '\u041b\u043e\u043a\u0430\u043b\u044c\u043d\u043e\u0435 \u0443\u0442\u043e\u0447\u043d\u0435\u043d\u0438\u0435' };
  const localIntent = /weight|servings?|portions?|quantity|calories?|kcal|protein|carbs?|fat|\u0432\u0435\u0441|\u043f\u043e\u0440\u0446|\u043a\u043e\u043b\u0438\u0447\u0435\u0441\u0442\u0432|\u043a\u043a\u0430\u043b|\u0431\u0435\u043b\u043a|\u0436\u0438\u0440|\u0443\u0433\u043b\u0435\u0432\u043e\u0434/i.test(text)
    && new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${amountToken})(?:[^\\p{L}\\p{N}]|$)`, 'iu').test(text);
  return localIntent ? { handled: true, error: '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u043f\u043e\u043d\u044f\u0442\u044c \u0447\u0438\u0441\u043b\u043e\u0432\u043e\u0435 \u0438\u0437\u043c\u0435\u043d\u0435\u043d\u0438\u0435. \u0423\u0442\u043e\u0447\u043d\u0438\u0442\u0435 \u0437\u043d\u0430\u0447\u0435\u043d\u0438\u0435.' } : { handled: false };
};

const totalsFor = (items) => items.reduce((sum, item) => {
  sum.weight += number(item.weight);
  for (const key of macroKeys) sum[key] += number(item[key]);
  return sum;
}, { weight: 0, calories: 0, protein: 0, fat: 0, carbs: 0 });

const currentAnalysis = (initial) => initial?.analysis?.current || initial?.analysis || (initial?.items?.length ? initial : null);

const applyAnalysis = (base, analysis) => {
  const items = normalizeItems(analysis?.items || []);
  const totals = totalsFor(items);
  return { ...base, ...analysis, ...totals, items, name: analysis?.name || base.name, photo: base.photo };
};

const snapshot = (form) => ({
  name: form.name, preparation: form.preparation || '', ingredients: form.ingredients || [], confidence: form.confidence || 0,
  items: normalizeItems(form.items || []), ...totalsFor(form.items || []),
});

export default function FoodForm({ date, initial, onSubmit, saving, onAnalyzeText, onAnalyzePhoto, onRefine, onAddProduct, analyzing }) {
  const [form, setForm] = useState(blank(date));
  const [mode, setMode] = useState(initial ? 'manual' : 'quick');
  const [description, setDescription] = useState('');
  const [refinement, setRefinement] = useState('');
  const [productText, setProductText] = useState('');
  const [versions, setVersions] = useState([]);
  const [refinementError, setRefinementError] = useState('');
  const [refineOpen, setRefineOpen] = useState(false);
  const analysis = Boolean(form.items?.length || versions.length);

  useEffect(() => {
    const base = initial ? { ...initial } : blank(date);
    const savedAnalysis = currentAnalysis(initial);
    const next = savedAnalysis ? applyAnalysis(base, savedAnalysis) : base;
    setForm(next);
    setMode(initial ? 'manual' : 'quick');
    const savedVersions = Array.isArray(initial?.analysis?.versions) ? initial.analysis.versions : [];
    setVersions(savedAnalysis ? (savedVersions.length ? savedVersions : [{ label: 'Исходный анализ', at: new Date().toISOString(), analysis: snapshot(next) }]) : []);
    setRefinement('');
    setProductText('');
    setRefinementError('');
    setRefineOpen(false);
  }, [initial, date]);

  const totals = useMemo(() => totalsFor(form.items || []), [form.items]);
  const set = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }));
  const record = (label, candidate) => setVersions((value) => {
    const next = { label, at: new Date().toISOString(), analysis: snapshot(candidate) };
    if (JSON.stringify(value.at(-1)?.analysis) === JSON.stringify(next.analysis)) return value;
    const updated = [...value, next];
    return updated.length <= 20 ? updated : [updated[0], ...updated.slice(-19)];
  });
  const setAnalyzedForm = (analysisResult, label) => setForm((value) => {
    const next = applyAnalysis(value, analysisResult);
    record(label, next);
    return next;
  });
  const updateItem = (index, key, raw) => setForm((value) => {
    const items = normalizeItems(value.items);
    const item = { ...items[index] };
    if (key === 'weight') {
      item.weight = raw;
      if (raw !== '') for (const macro of macroKeys) item[macro] = rounded(number(item.per100?.[macro]) * number(raw) / 100);
    } else if (key === 'quantity' || key === 'servings') {
      const oldValue = number(item[key]) || 1;
      const nextValue = raw === '' ? '' : number(raw);
      const factor = (nextValue === '' ? 1 : nextValue) / oldValue;
      item[key] = nextValue;
      item.weight = rounded(number(item.weight) * factor);
      for (const macro of macroKeys) item[macro] = rounded(number(item[macro]) * factor);
    } else if (macroKeys.includes(key)) {
      item[key] = raw;
      item.per100 = { ...item.per100, [key]: item.weight ? number(raw) / number(item.weight) * 100 : 0 };
    } else item[key] = raw;
    items[index] = item;
    return { ...value, ...totalsFor(items), items };
  });
  const commitLocalChange = (label) => record(label, { ...form, ...totals });
  const removeItem = (index) => setForm((value) => {
    const items = value.items.filter((_, itemIndex) => itemIndex !== index);
    const next = { ...value, ...totalsFor(items), items };
    record(`Удалён продукт «${value.items[index].name}»`, next);
    return next;
  });
  const addProductFromText = async (text, label) => {
    const normalized = text.trim();
    if (!normalized) return false;
    const result = await onAddProduct(normalized);
    const additions = normalizeItems(Array.isArray(result) ? result : result?.items || [result]);
    if (!additions.length) return false;
    setForm((value) => {
      const items = [...normalizeItems(value.items), ...additions];
      const next = { ...value, ...totalsFor(items), items };
      record(label || `Добавлен продукт: ${normalized}`, next);
      return next;
    });
    return true;
  };
  const addProduct = async () => {
    if (await addProductFromText(productText, '')) setProductText('');
  };
  const openRefine = () => { setRefinementError(''); setRefineOpen(true); };
  const closeRefine = () => { setRefineOpen(false); setRefinement(''); setRefinementError(''); };
  const refine = async () => {
    const comment = refinement.trim();
    if (!comment) return;
    setRefinementError('');
    const local = applyLocalCorrection(form, comment);
    if (local.handled) {
      if (local.error) { setRefinementError(local.error); return; }
      setForm(local.form);
      record(local.label, local.form);
      closeRefine();
      return;
    }
    const result = await onRefine({ previous: snapshot(form), comment, photo: form.photo });
    if (result) {
      setAnalyzedForm(result, `Уточнение: ${comment}`);
      closeRefine();
    }
  };
  const undo = () => {
    if (versions.length < 2) return;
    const nextVersions = versions.slice(0, -1);
    setVersions(nextVersions);
    setForm((value) => applyAnalysis(value, nextVersions.at(-1).analysis));
  };
  const reset = () => {
    if (!versions.length) return;
    setVersions(versions.slice(0, 1));
    setForm((value) => applyAnalysis(value, versions[0].analysis));
  };
  const attachPhoto = async (event) => {
    try { const photo = await resizeImage(event.target.files[0]); setForm((value) => ({ ...value, photo })); }
    catch { event.target.value = ''; }
  };
  const analyzePhoto = async (event) => {
    const file = event.target.files[0]; event.target.value = '';
    if (file) await onAnalyzePhoto(file);
  };
  const analyzeText = async (event) => {
    event.preventDefault();
    if (description.trim()) await onAnalyzeText(description.trim());
  };
  const submit = (event) => {
    event.preventDefault();
    const payload = analysis ? { ...form, ...totals, analysis: { current: snapshot(form), versions } } : form;
    onSubmit(payload);
  };

  if (mode === 'quick') return <div className="food-mode-panel">
    <div className="mode-switch"><button className="active" type="button">Быстрый AI</button><button type="button" onClick={() => setMode('manual')}>Ввести вручную</button></div>
    <form className="quick-ai-form" onSubmit={analyzeText}><label><span>Что съели?</span><textarea autoFocus required rows="4" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Например: курица 200 г, рис 150 г или бургер и картошка"/></label><div className="quick-examples"><span>курица 200 г + рис 150 г</span><span>овсянка с бананом 350 г</span><span>бургер и картошка</span></div><button className="primary-button" disabled={analyzing || !description.trim()}><Icon name="spark"/>{analyzing ? 'Рассчитываем…' : 'Рассчитать AI'}</button></form>
    <div className="quick-divider"><span>или</span></div><label className={`secondary-button photo-ai-button ${analyzing ? 'disabled' : ''}`}><Icon name="camera"/>Сфотографировать еду<input type="file" accept="image/*" capture="environment" disabled={analyzing} onChange={analyzePhoto}/></label><p className="form-help">AI создаст черновик. Ничего не сохранится без вашего подтверждения.</p>
  </div>;

  return <>
    <form className="form-stack" onSubmit={submit}>
    {!initial && <div className="mode-switch"><button type="button" onClick={() => setMode('quick')}>Быстрый AI</button><button className="active" type="button">Ввести вручную</button></div>}
    <label className="photo-field">{form.photo ? <FoodPhoto src={form.photo} alt="Фото блюда"/> : <div><Icon name="camera" size={28}/><strong>Добавить фото</strong><span>Фото сохранится вместе с записью</span></div>}<input type="file" accept="image/*" capture="environment" onChange={attachPhoto}/></label>
    {analysis && <section className="analysis-editor">
      <div className="analysis-heading"><div><span className="eyebrow">Результат AI</span><h3>{form.name || 'Блюдо'}</h3><p>{form.preparation || 'Способ приготовления не определён'}</p></div><strong>{Math.round(number(form.confidence))}%</strong></div>
      <div className="analysis-items">{form.items.map((item, index) => <details className={`analysis-item ${number(item.confidence) < 70 ? 'low-confidence' : ''}`} key={item.id} open={form.items.length < 4}>
        <summary><span><strong>{item.name}</strong><small>{rounded(item.weight)} г · {rounded(item.calories)} ккал</small></span><b>{Math.round(number(item.confidence))}%</b></summary>
        {number(item.confidence) < 70 && <p className="confidence-warning">Возможно, этот продукт определён неверно.</p>}
        <div className="item-fields"><label><span>Название</span><input value={item.name} onChange={(event) => updateItem(index, 'name', event.target.value)} onBlur={() => commitLocalChange('Изменено название продукта')}/></label><label><span>Бренд</span><input value={item.brand} onChange={(event) => updateItem(index, 'brand', event.target.value)} onBlur={() => commitLocalChange('Изменён бренд')}/></label><label><span>Вес, г</span><input type="number" min="0" step="1" value={item.weight} onChange={(event) => updateItem(index, 'weight', event.target.value)} onBlur={() => commitLocalChange('Изменён вес')}/></label><label><span>Количество</span><input type="number" min="0" step="1" value={item.quantity} onChange={(event) => updateItem(index, 'quantity', event.target.value)} onBlur={() => commitLocalChange('Изменено количество')}/></label><label><span>Порции</span><input type="number" min="0" step="0.5" value={item.servings} onChange={(event) => updateItem(index, 'servings', event.target.value)} onBlur={() => commitLocalChange('Изменено число порций')}/></label><label><span>Приготовление</span><input value={item.preparation} onChange={(event) => updateItem(index, 'preparation', event.target.value)} onBlur={() => commitLocalChange('Изменён способ приготовления')}/></label>{macroKeys.map((key) => <label key={key}><span>{key === 'calories' ? 'Ккал' : key === 'protein' ? 'Белки' : key === 'fat' ? 'Жиры' : 'Углеводы'}</span><input type="number" min="0" step="0.1" value={item[key]} onChange={(event) => updateItem(index, key, event.target.value)} onBlur={() => commitLocalChange('КБЖУ изменено вручную')}/></label>)}</div>
        <button className="danger-text-button" type="button" onClick={() => removeItem(index)}><Icon name="trash" size={15}/>Удалить продукт</button>
      </details>)}</div>
      <div className="analysis-total"><span>Итого</span><strong>{rounded(totals.weight)} г · {rounded(totals.calories)} ккал</strong><small>Б {rounded(totals.protein)} · Ж {rounded(totals.fat)} · У {rounded(totals.carbs)}</small></div>
      <div className="analysis-action"><input value={productText} onChange={(event) => setProductText(event.target.value)} placeholder="20 г кетчупа или 1 яйцо"/><button type="button" onClick={addProduct} disabled={analyzing || !productText.trim()}>Добавить продукт</button></div>
      <button className="secondary-button refine-open" type="button" onClick={openRefine} disabled={analyzing}><Icon name="edit" size={16}/>{analyzing ? 'Уточняем…' : 'Уточнить анализ'}</button>
      <div className="version-actions"><span>Версия {versions.length || 1}</span><button type="button" onClick={undo} disabled={versions.length < 2}>Отменить последнее</button><button type="button" onClick={reset} disabled={versions.length < 2}>Вернуть исходный</button></div>
    </section>}
    <label><span>Название блюда</span><input required value={form.name} onChange={set('name')} placeholder="Например, овсянка с ягодами"/></label>
    <div className="form-grid two"><label><span>Дата</span><input required type="date" value={form.entry_date} onChange={set('entry_date')}/></label><label><span>Приём пищи</span><select value={form.meal_type} onChange={set('meal_type')}><option value="breakfast">Завтрак</option><option value="lunch">Обед</option><option value="dinner">Ужин</option><option value="snack">Перекус</option></select></label></div>
    <div className="form-grid two"><label><span>Вес, г</span><input required min="0" step="1" type="number" value={analysis ? rounded(totals.weight) : form.weight} onChange={analysis ? undefined : set('weight')} readOnly={analysis}/></label><label><span>Калории, ккал</span><input required min="0" step="1" type="number" value={analysis ? rounded(totals.calories) : form.calories} onChange={analysis ? undefined : set('calories')} readOnly={analysis}/></label></div>
    <div className="form-grid three"><label><span>Белки, г</span><input min="0" step="0.1" type="number" value={analysis ? rounded(totals.protein) : form.protein} onChange={analysis ? undefined : set('protein')} readOnly={analysis}/></label><label><span>Жиры, г</span><input min="0" step="0.1" type="number" value={analysis ? rounded(totals.fat) : form.fat} onChange={analysis ? undefined : set('fat')} readOnly={analysis}/></label><label><span>Углеводы, г</span><input min="0" step="0.1" type="number" value={analysis ? rounded(totals.carbs) : form.carbs} onChange={analysis ? undefined : set('carbs')} readOnly={analysis}/></label></div>
    <button className="primary-button" disabled={saving}><Icon name="check"/>{saving ? 'Сохраняем…' : initial?.id ? 'Сохранить изменения' : initial ? 'Подтвердить и добавить' : 'Добавить вручную'}</button>
    </form>
    {refineOpen && <Modal title="Уточнить анализ" className="refine-modal" onClose={closeRefine}>
      <div className="refine-dialog">
        <p>Опишите исправление обычными словами. Фото и текущий анализ уже учтены — новая запись не создаётся.</p>
        <textarea autoFocus rows="4" value={refinement} onChange={(event) => setRefinement(event.target.value)} placeholder="Например: это индейка, а не курица; готовили в аэрогриле; тут две порции; убери масло"/>
        {refinementError && <p className="confidence-warning">{refinementError}</p>}
        <div className="refine-actions">
          <button className="secondary-button" type="button" onClick={closeRefine}>Отмена</button>
          <button className="primary-button" type="button" onClick={refine} disabled={analyzing || !refinement.trim()}><Icon name="spark"/>{analyzing ? 'Уточняем…' : 'Применить'}</button>
        </div>
      </div>
    </Modal>}
  </>;
}
