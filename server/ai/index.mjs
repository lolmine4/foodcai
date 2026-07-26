import { analyzeCoachWithOpenRouter, analyzeTextWithOpenRouter, analyzeWithOpenRouter, refineWithOpenRouter, testOpenRouter } from './providers/openrouter.mjs';

export function aiStatus(config = {}) {
  const key = config.apiKey || process.env.OPENROUTER_API_KEY;
  return { configured: Boolean(key), provider: key ? 'openrouter' : 'none', model: config.model || 'auto', supported: ['openrouter'] };
}

const requireOpenRouter = (config) => {
  if (!aiStatus(config).configured) throw new Error('API ключ OpenRouter не настроен');
};

export async function analyzeFoodPhoto(photo, config = {}) {
  requireOpenRouter(config);
  return analyzeWithOpenRouter(photo, config);
}

export async function analyzeFoodText(description, config = {}) {
  requireOpenRouter(config);
  const text = String(description || '').trim();
  if (text.length < 2) throw new Error('Опишите, что вы съели');
  return analyzeTextWithOpenRouter(text, config);
}

export async function refineFoodAnalysis(input, config = {}) {
  requireOpenRouter(config);
  const comment = String(input?.comment || '').trim();
  if (comment.length < 2) throw new Error('Опишите, что нужно уточнить');
  if (!input?.previous || typeof input.previous !== 'object') throw new Error('Нет исходного анализа');
  // Only inline images may reach the model. Without this an arbitrary URL would
  // be forwarded as image_url and fetched by the provider on our behalf.
  const photo = typeof input.photo === 'string' && input.photo.startsWith('data:image/') ? input.photo : null;
  return refineWithOpenRouter({ photo, previous: input.previous, comment }, config);
}

export async function testAiConnection(config = {}) {
  requireOpenRouter(config);
  const model = await testOpenRouter(config);
  return { ok: true, provider: 'openrouter', model };
}

export async function analyzeCoach(report, config = {}) {
  if (!aiStatus(config).configured) return null;
  return analyzeCoachWithOpenRouter(report, config);
}
