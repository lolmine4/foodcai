export const MODEL_CATALOG = {
  auto: { id: 'auto', label: 'Auto', description: 'Лучшая модель выбирается под задачу' },
  gemini35Vision: { id: 'google/gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', description: 'Быстрый vision fallback', group: 'vision' },
  gemini25Vision: { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash', description: 'Рекомендуемая vision-модель для точного распознавания еды', group: 'vision' },
  gemmaVision: { id: 'google/gemma-4-26b-a4b-it:free', label: 'Gemma 4 26B A4B', description: 'Vision fallback', group: 'vision' },
  nemotron12Vision: { id: 'nvidia/nemotron-nano-12b-v2-vl:free', label: 'Nemotron Nano 12B 2 VL', description: 'Vision fallback', group: 'vision' },
  nemotron9Vision: { id: 'nvidia/nemotron-nano-9b-v2:free', label: 'Nemotron Nano 9B V2', description: 'Быстрый vision fallback', group: 'vision' },
  nemotronUltra: { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra', description: 'Текстовый fallback', group: 'text' },
  gemmaAnalysis: { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B', description: 'Анализ данных и выводы', group: 'text' },
  nemotronSuper: { id: 'nvidia/nemotron-3-super-120b-a12b:free', label: 'Nemotron 3 Super', description: 'Служебный быстрый fallback', group: 'text', hidden: true },
  gptOss: { id: 'openai/gpt-oss-20b:free', label: 'GPT OSS 20B', description: 'Быстрый текстовый fallback', group: 'text' },
};

export const TASK_MODELS = {
  food_photo: ['gemini25Vision', 'gemini35Vision'],
  nutrition_label: ['gemini25Vision', 'gemini35Vision'],
  food_text: ['gemini35Vision', 'gemini25Vision', 'nemotronUltra', 'gemmaAnalysis', 'gptOss'],
  food_refinement: ['gemini25Vision', 'gemini35Vision'],
  coach: ['gemini35Vision', 'gemini25Vision', 'nemotronUltra', 'gemmaAnalysis', 'gptOss'],
  weekly_analysis: ['gemini35Vision', 'gemini25Vision', 'nemotronUltra', 'gemmaAnalysis', 'gptOss'],
  connection_test: ['gemini35Vision', 'gemini25Vision', 'nemotronUltra', 'gemmaAnalysis', 'nemotronSuper', 'gptOss'],
  fast_fallback: ['nemotronSuper', 'gptOss'],
};

const fixedVisionTasks = new Set(['food_photo', 'nutrition_label', 'food_refinement']);
const fallbackReason = (status, message = '') => {
  const text = String(message).toLowerCase();
  if (status === 429 || /rate.?limit/.test(text)) return 'rate_limited';
  if ([408, 504, 524].includes(status) || /timed? ?out|timeout/.test(text)) return 'timeout';
  if (status === 529 || /overload|capacity/.test(text)) return 'overloaded';
  if (status === 404 || /no (?:available )?endpoints?/.test(text)) return 'no_endpoint';
  if ([500, 502, 503].includes(status) || /provider.*unavailable|service unavailable/.test(text)) return 'provider_unavailable';
  return null;
};
const endpoint = 'https://openrouter.ai/api/v1/chat/completions';
const asciiHeader = (value, fallback) => { const text = String(value || fallback); return [...text].every((character) => character.charCodeAt(0) <= 127) ? text : fallback; };
const headersFor = (apiKey) => ({ Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': asciiHeader(process.env.OPENROUTER_SITE_URL, 'http://localhost:5173'), 'X-OpenRouter-Title': asciiHeader(process.env.OPENROUTER_APP_NAME, 'FOODCAI') });

export function modelOptions() {
  return Object.values(MODEL_CATALOG).filter((model) => model.id !== 'auto' && !model.hidden).map((model) => ({ ...model, recommended: model.id === MODEL_CATALOG.gemini25Vision.id }));
}

export function resolve({ task, selected = 'auto', preferred, allowFallback = true }) {
  const configured = TASK_MODELS[task] || TASK_MODELS.fast_fallback;
  const automatic = !selected || selected === 'auto';
  if (!automatic) return [selected];
  const chain = configured.map((key) => MODEL_CATALOG[key].id);
  const unique = [...new Set(chain)];
  if (!fixedVisionTasks.has(task) && preferred && unique.includes(preferred)) unique.splice(unique.indexOf(preferred), 1), unique.unshift(preferred);
  return allowFallback ? unique : unique.slice(0, 1);
}

export async function requestOpenRouter({ task, selected = 'auto', preferred, apiKey, body, allowFallback = true, testRequest = false }) {
  const unique = resolve({ task, selected, preferred, allowFallback });
  const errors = [];
  for (const [index, model] of unique.entries()) {
    const requestBody = { ...body, model };
    console.info(JSON.stringify({ event: 'ai_request_started', provider: 'openrouter', task, model, attempt: index + 1 }));
    if (testRequest) console.info(JSON.stringify({ event: 'ai_test_request', provider: 'openrouter', task, model, max_tokens: requestBody.max_tokens }));
    const startedAt = Date.now();
    let response;
    try {
      response = await fetch(endpoint, { method: 'POST', headers: headersFor(apiKey), body: JSON.stringify(requestBody), signal: AbortSignal.timeout(30000) });
    } catch (error) {
      const reason = error.name === 'TimeoutError' || /timeout/i.test(error.message) ? 'timeout' : 'provider_unavailable';
      console.info(JSON.stringify({ event: 'ai_request_completed', provider: 'openrouter', task, model, duration_ms: Date.now() - startedAt, status: 'network_error', input_tokens: null, output_tokens: null, retry_reason: reason, will_retry: index < unique.length - 1 }));
      errors.push(`${model}: ${reason}`);
      continue;
    }
    let preview;
    try { preview = await response.clone().json(); } catch {}
    const usage = preview?.usage || {};
    const inputTokens = usage.prompt_tokens ?? usage.input_tokens ?? null;
    const outputTokens = usage.completion_tokens ?? usage.output_tokens ?? null;
    if (response.ok) {
      console.info(JSON.stringify({ event: 'ai_request_completed', provider: 'openrouter', task, model, duration_ms: Date.now() - startedAt, status: response.status, input_tokens: inputTokens, output_tokens: outputTokens, retry_reason: null, will_retry: false }));
      return { response, model };
    }
    let message = `OpenRouter: ${response.status}`;
    try { const data = await response.json(); message = data?.error?.message || data?.message || message; } catch {}
    errors.push(`${model}: ${message}`);
    const reason = fallbackReason(response.status, message);
    console.info(JSON.stringify({ event: 'ai_request_completed', provider: 'openrouter', task, model, duration_ms: Date.now() - startedAt, status: response.status, input_tokens: inputTokens, output_tokens: outputTokens, retry_reason: reason, will_retry: Boolean(reason && index < unique.length - 1) }));
    if (!reason) break;
  }
  throw new Error(errors.length ? `Все подходящие AI-модели временно недоступны. ${errors.at(-1).split(': ').slice(1).join(': ')}` : 'AI-модели временно недоступны');
}
