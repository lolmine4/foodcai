import { coachPrompt, extractCoachJson, extractJson, foodAnalysisPrompt, foodRefinementPrompt, foodRefinementSystemPrompt, foodTextPrompt, jsonOnlySystemPrompt, providerResponse } from '../core.mjs';
import { requestOpenRouter } from '../model-router.mjs';

const textFrom = (data) => { const content = data.choices?.[0]?.message?.content; return Array.isArray(content) ? content.map((item) => item.text || '').join('') : content; };
const routed = async (task, config, apiKey, body, options = {}) => {
  const result = await requestOpenRouter({ task, selected: config.model || 'auto', preferred: config.preferredModel, apiKey, body, ...options });
  config.onModelSuccess?.(task, result.model);
  return { data: await providerResponse(result.response), model: result.model };
};

const foodJson = async (task, config, apiKey, body, retryInvalid = true) => {
  const first = await routed(task, config, apiKey, body);
  try {
    return extractJson(textFrom(first.data), { task, model: first.model, attempt: 1 });
  } catch (error) {
    if (error.code !== 'INVALID_AI_JSON' || !retryInvalid) throw error;
    console.info(JSON.stringify({ event: 'ai_retry', provider: 'openrouter', task, model: first.model, retry_reason: 'invalid_json', attempt: 2 }));
    const retryBody = { ...body, messages: body.messages.map((message) => message.role === 'system' ? { ...message, content: 'Return one valid JSON object only.' } : message) };
    const second = await routed(task, { ...config, model: first.model, preferredModel: null }, apiKey, retryBody);
    return extractJson(textFrom(second.data), { task, model: second.model, attempt: 2 });
  }
};

export async function analyzeWithOpenRouter(photo, config = {}) {
  const apiKey = config.apiKey || process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('API ключ OpenRouter не настроен');
  const task = config.task || 'food_photo';
  return foodJson(task, config, apiKey, { max_tokens: 480, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: jsonOnlySystemPrompt }, { role: 'user', content: [{ type: 'text', text: foodAnalysisPrompt }, { type: 'image_url', image_url: { url: photo, detail: 'high' } }] }] });
}

export async function testOpenRouter(config = {}) {
  const apiKey = config.apiKey || process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('API ключ OpenRouter не настроен');
  const result = await requestOpenRouter({ task: 'connection_test', selected: config.model || 'auto', preferred: config.preferredModel, apiKey, body: { max_tokens: 8, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: jsonOnlySystemPrompt }, { role: 'user', content: '{"ok":true}' }] }, testRequest: true });
  config.onModelSuccess?.('connection_test', result.model);
  await providerResponse(result.response);
  return result.model;
}


export async function analyzeTextWithOpenRouter(description, config = {}) {
  const apiKey = config.apiKey || process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('API ключ OpenRouter не настроен');
  const task = config.task || 'food_text';
  return foodJson(task, config, apiKey, { max_tokens: 420, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: jsonOnlySystemPrompt }, { role: 'user', content: foodTextPrompt(description) }] });
}

export async function refineWithOpenRouter({ photo, previous, comment }, config = {}) {
  const apiKey = config.apiKey || process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('API ключ OpenRouter не настроен');
  const content = [{ type: 'text', text: foodRefinementPrompt(previous, comment) }];
  if (photo) content.push({ type: 'image_url', image_url: { url: photo, detail: 'high' } });
  return foodJson('food_refinement', config, apiKey, { max_tokens: 480, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: foodRefinementSystemPrompt }, { role: 'user', content }] }, false);
}

export async function analyzeCoachWithOpenRouter(report, config = {}) {
  const apiKey = config.apiKey || process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('API ключ OpenRouter не настроен');
  const { data } = await routed(config.task || 'coach', config, apiKey, { max_tokens: 96, temperature: 0.2, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: jsonOnlySystemPrompt }, { role: 'user', content: coachPrompt(report) }] });
  return extractCoachJson(textFrom(data));
}


