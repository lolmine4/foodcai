const analysisShape = `{"food":"","preparation":"","ingredients":[],"items":[{"name":"","grams":0,"quantity":1,"servings":1,"brand":"","preparation":"","calories":0,"protein":0,"fat":0,"carbs":0,"confidence":0}]}`;

const compactAnalysis = (previous = {}) => ({
  name: previous.name || '',
  preparation: previous.preparation || '',
  ingredients: Array.isArray(previous.ingredients) ? previous.ingredients : [],
  confidence: previous.confidence || 0,
  items: Array.isArray(previous.items) ? previous.items.slice(0, 16).map((item) => ({
    name: item.name, grams: item.weight ?? item.grams, quantity: item.quantity, servings: item.servings,
    brand: item.brand, preparation: item.preparation, calories: item.calories,
    protein: item.protein, fat: item.fat, carbs: item.carbs, confidence: item.confidence,
  })) : [],
});

export const jsonOnlySystemPrompt = 'Return one JSON object only. No prose, markdown, explanations, or reasoning.';
export const foodAnalysisPrompt = `Identify all visible food. Use Russian names. Schema:${analysisShape} Confidence 0-100. If no food:{"is_food":false}`;
export const foodTextPrompt = (description) => `Food:${String(description).slice(0, 800)} Schema:${analysisShape} Use Russian names; confidence 0-100. If not food:{"is_food":false}`;
export const foodRefinementSystemPrompt = 'Apply only the correction. For each item it changes, recompute name, preparation, calories, protein, fat and carbs from the corrected food. Copy unaffected items unchanged. Return one JSON object only; no prose, markdown, explanations, or reasoning.';
export const foodRefinementPrompt = (previous, comment) => `Schema:${analysisShape} Previous:${JSON.stringify(compactAnalysis(previous))} Correction:${String(comment).slice(0, 400)}`;

export function splitDataUrl(photo) {
  const match = String(photo).match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) throw new Error('Некорректное изображение');
  return { mediaType: match[1], base64: match[2] };
}

const nonNegative = (input) => Math.max(0, Number(input) || 0);

const closeJson = (value) => {
  const stack = [];
  let quoted = false;
  let escaped = false;
  for (const character of value) {
    if (escaped) { escaped = false; continue; }
    if (character === '\\' && quoted) { escaped = true; continue; }
    if (character === '"') { quoted = !quoted; continue; }
    if (quoted) continue;
    if (character === '{') stack.push('}');
    else if (character === '[') stack.push(']');
    else if ((character === '}' || character === ']') && stack.at(-1) === character) stack.pop();
  }
  return value + stack.reverse().join('');
};

const repairJson = (value) => closeJson(value
  .replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
  .replace(/([{,]\s*)([\p{L}_][\p{L}\p{N}_-]*)(\s*:)/gu, '$1"$2"$3')
  .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_match, content) => `"${content.replace(/"/g, '\"')}"`)
  .replace(/\b(?:NaN|Infinity|-Infinity)\b/g, '0'))
  .replace(/,\s*([}\]])/g, '$1');

const jsonCandidate = (value) => {
  const text = String(value || '').replace(/```json|```/gi, '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0) throw new Error('AI не вернул JSON');
  return end >= start ? text.slice(start, end + 1) : text.slice(start);
};

export function extractJson(value, context = {}) {
  let parsed;
  let repaired = false;
  try {
    const candidate = jsonCandidate(value);
    try { parsed = JSON.parse(candidate); }
    catch { parsed = JSON.parse(repairJson(candidate)); repaired = true; }
  } catch (cause) {
    console.info(JSON.stringify({ event: 'ai_json_validation', task: context.task || null, model: context.model || null, attempt: context.attempt || 1, valid: false, repaired: false, error: cause.message }));
    const error = new Error('AI вернул некорректный JSON');
    error.code = 'INVALID_AI_JSON';
    error.cause = cause;
    throw error;
  }
  console.info(JSON.stringify({ event: 'ai_json_validation', task: context.task || null, model: context.model || null, attempt: context.attempt || 1, valid: true, repaired }));
  if (parsed.is_food === false || (!parsed.food && !parsed.name)) throw new Error('NOT_FOOD');
  const itemFrom = (item, index) => ({
    id: String(item.id || `item-${index + 1}`),
    name: String(item.name || item.food || `Продукт ${index + 1}`).trim(),
    weight: nonNegative(item.grams ?? item.weight),
    quantity: nonNegative(item.quantity) || 1,
    servings: nonNegative(item.servings) || 1,
    brand: String(item.brand || '').trim().slice(0, 100),
    preparation: String(item.preparation || '').trim().slice(0, 140),
    calories: nonNegative(item.calories), protein: nonNegative(item.protein),
    fat: nonNegative(item.fat), carbs: nonNegative(item.carbs),
    confidence: Math.min(100, Math.round(nonNegative(item.confidence))),
  });
  const parsedItems = Array.isArray(parsed.items) ? parsed.items.slice(0, 16).map(itemFrom).filter((item) => item.name) : [];
  const items = parsedItems.length ? parsedItems : [itemFrom({ ...parsed, name: parsed.food || parsed.name, grams: parsed.grams ?? parsed.weight }, 0)];
  const totals = items.reduce((sum, item) => ({
    weight: sum.weight + item.weight, calories: sum.calories + item.calories,
    protein: sum.protein + item.protein, fat: sum.fat + item.fat, carbs: sum.carbs + item.carbs,
  }), { weight: 0, calories: 0, protein: 0, fat: 0, carbs: 0 });
  return {
    name: String(parsed.food || parsed.name).trim(), ...totals,
    ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients.map(String).filter(Boolean).slice(0, 16) : [],
    preparation: String(parsed.preparation || '').trim().slice(0, 140), items,
    source: 'ai',
    confidence: Math.min(100, Math.round(nonNegative(parsed.confidence))) || Math.round(items.reduce((sum, item) => sum + item.confidence, 0) / items.length),
  };
}

export async function providerResponse(response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || data?.message || `AI API: ${response.status}`);
  return data;
}

export const coachPrompt = (report) => `Russian summary <=220 chars; no medical or unsupported claims. JSON:{"summary":""} Data:${JSON.stringify(report)}`;

export function extractCoachJson(value) {
  const text = String(value || '').replace(/```json|```/gi, '').trim();
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('AI не вернул итог');
  const summary = String(JSON.parse(text.slice(start, end + 1)).summary || '').trim().replace(/\s+/g, ' ');
  if (!summary) throw new Error('AI не вернул итог');
  return { summary: summary.slice(0, 260) };
}
