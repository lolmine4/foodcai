import { cloudEnabled, supabase } from './supabase';

async function request(url, options = {}) {
  const session = cloudEnabled ? (await supabase.auth.getSession()).data.session : null;
  const response = await fetch(url, { headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}), ...options.headers }, ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Не удалось выполнить запрос');
  return data;
}

const defaults = { calorie_goal: 2000, protein_goal: 160, fat_goal: 70, carbs_goal: 220 };
const aiDefaults = { provider: 'openrouter', api_key: '', model: 'auto' };
const shiftDate = (date, amount) => { const value = new Date(`${date}T12:00:00Z`); value.setUTCDate(value.getUTCDate() + amount); return value.toISOString().slice(0, 10); };
const userId = async () => { const { data, error } = await supabase.auth.getUser(); if (error || !data.user) throw new Error('Требуется авторизация'); return data.user.id; };
const friendlyError = (error) => String(error?.message || 'Не удалось выполнить запрос');
const checked = (result) => { if (result.error) throw new Error(friendlyError(result.error)); return result.data; };
const foodColumns = 'id,user_id,entry_date,name,meal_type,weight,calories,protein,fat,carbs,photo,ai_status,created_at,updated_at';
const foodRecord = (body) => ({
  entry_date: body.entry_date, name: body.name, meal_type: body.meal_type,
  weight: Number(body.weight) || 0, calories: Number(body.calories) || 0,
  protein: Number(body.protein) || 0, fat: Number(body.fat) || 0, carbs: Number(body.carbs) || 0,
  photo: body.photo || null, ai_status: body.ai_status || (body.photoEstimate || body.textEstimate ? 'ai' : 'manual'),
});

async function cloudSettings() {
  const id = await userId();
  const rows = checked(await supabase.from('nutrition_settings').select('*').eq('user_id', id).limit(1));
  if (rows[0]) return rows[0];
  return checked(await supabase.from('nutrition_settings').insert({ user_id: id, ...defaults }).select().single());
}

async function cloudAiSettings() {
  const id = await userId();
  const rows = checked(await supabase.from('ai_settings').select('*').eq('user_id', id).limit(1));
  return rows[0] || { ...aiDefaults, user_id: id };
}

async function cloudDashboard(date) {
  const id = await userId();
  const start = shiftDate(date, -6);
  const [foodsResult, settings, weightResult, recentResult, streakResult] = await Promise.all([
    supabase.from('food_entries').select(foodColumns).eq('user_id', id).eq('entry_date', date).order('created_at', { ascending: false }),
    cloudSettings(),
    supabase.from('weight_entries').select('weight,entry_date').eq('user_id', id).lte('entry_date', date).order('entry_date', { ascending: false }).limit(1),
    supabase.from('food_entries').select('entry_date,calories').eq('user_id', id).gte('entry_date', start).lte('entry_date', date),
    supabase.from('food_entries').select('entry_date').eq('user_id', id).lte('entry_date', date).order('entry_date', { ascending: false }).limit(366),
  ]);
  const foods = checked(foodsResult);
  const recent = checked(recentResult);
  const totals = foods.reduce((sum, food) => ({ calories: sum.calories + Number(food.calories), protein: sum.protein + Number(food.protein), fat: sum.fat + Number(food.fat), carbs: sum.carbs + Number(food.carbs) }), { calories: 0, protein: 0, fat: 0, carbs: 0 });
  const dates = new Set(checked(streakResult).map((food) => food.entry_date));
  let streak = 0, cursor = date;
  while (dates.has(cursor)) { streak += 1; cursor = shiftDate(cursor, -1); }
  return { date, settings, totals, foods, stats: { streak, average_calories_7d: Math.round(recent.reduce((sum, food) => sum + Number(food.calories), 0) / 7), latest_weight: checked(weightResult)[0] || null } };
}

async function cloudDays() {
  const id = await userId();
  const foods = checked(await supabase.from('food_entries').select('entry_date,calories,protein,fat,carbs').eq('user_id', id).order('entry_date', { ascending: false }));
  const map = new Map();
  for (const food of foods) {
    const day = map.get(food.entry_date) || { entry_date: food.entry_date, calories: 0, protein: 0, fat: 0, carbs: 0, entries: 0 };
    day.calories += Number(food.calories); day.protein += Number(food.protein); day.fat += Number(food.fat); day.carbs += Number(food.carbs); day.entries += 1;
    map.set(food.entry_date, day);
  }
  return { days: [...map.values()], settings: await cloudSettings() };
}

async function cloudCreateFood(body) {
  const id = await userId();
  return checked(await supabase.from('food_entries').insert({ ...foodRecord(body), user_id: id }).select(foodColumns).single());
}

async function cloudCoachData() {
  const id = await userId();
  const end = new Date().toISOString().slice(0, 10);
  const start = shiftDate(end, -20);
  const [foodsResult, weightsResult, settings] = await Promise.all([
    supabase.from('food_entries').select('entry_date,name,meal_type,calories,protein,fat,carbs').eq('user_id', id).gte('entry_date', start).lte('entry_date', end).order('entry_date'),
    supabase.from('weight_entries').select('entry_date,weight').eq('user_id', id).gte('entry_date', start).lte('entry_date', end).order('entry_date'),
    cloudSettings(),
  ]);
  return { foods: checked(foodsResult), weights: checked(weightsResult), settings, end_date: end };
}

const localApi = {
  dashboard: (date) => request(`/api/dashboard?date=${date}`), days: () => request('/api/days'),
  quickAdd: (body) => request('/api/quick-add', { method: 'POST', body: JSON.stringify(body) }),
  createFood: (body) => request('/api/foods', { method: 'POST', body: JSON.stringify(body) }),
  updateFood: (id, body) => request(`/api/foods/${id}`, { method: 'PUT', body: JSON.stringify(body) }), deleteFood: (id) => request(`/api/foods/${id}`, { method: 'DELETE' }),
  weights: () => request('/api/weights'), createWeight: (body) => request('/api/weights', { method: 'POST', body: JSON.stringify(body) }), deleteWeight: (id) => request(`/api/weights/${id}`, { method: 'DELETE' }),
  settings: () => request('/api/settings'), updateSettings: (body) => request('/api/settings', { method: 'PUT', body: JSON.stringify(body) }),
  aiSettings: () => request('/api/ai/settings'), updateAiSettings: (body) => request('/api/ai/settings', { method: 'PUT', body: JSON.stringify(body) }),
  coachData: () => request('/api/ai/coach-data'),
};

const cloudApi = {
  dashboard: cloudDashboard, days: cloudDays,
  createFood: cloudCreateFood,
  updateFood: async (entryId, body) => { const id = await userId(); return checked(await supabase.from('food_entries').update({ ...foodRecord(body), updated_at: new Date().toISOString() }).eq('id', entryId).eq('user_id', id).select(foodColumns).single()); },
  deleteFood: async (entryId) => { const id = await userId(); checked(await supabase.from('food_entries').delete().eq('id', entryId).eq('user_id', id)); return { ok: true }; },
  quickAdd: async (body) => { const parsed = await request('/api/quick-parse', { method: 'POST', body: JSON.stringify({ text: body.text }) }); const foods = []; for (const food of parsed.foods) foods.push(await cloudCreateFood({ ...food, entry_date: body.entry_date, meal_type: body.meal_type, ai_status: 'quick' })); return { foods }; },
  weights: async () => { const id = await userId(); return checked(await supabase.from('weight_entries').select('*').eq('user_id', id).order('entry_date')); },
  createWeight: async (body) => { const id = await userId(); return checked(await supabase.from('weight_entries').insert({ ...body, user_id: id }).select().single()); },
  deleteWeight: async (entryId) => { const id = await userId(); checked(await supabase.from('weight_entries').delete().eq('id', entryId).eq('user_id', id)); return { ok: true }; },
  settings: cloudSettings,
  updateSettings: async (body) => { const id = await userId(); return checked(await supabase.from('nutrition_settings').upsert({ user_id: id, calorie_goal: body.calorie_goal, protein_goal: body.protein_goal, fat_goal: body.fat_goal, carbs_goal: body.carbs_goal, updated_at: new Date().toISOString() }).select().single()); },
  aiSettings: () => request('/api/ai/settings'),
  updateAiSettings: (body) => request('/api/ai/settings', { method: 'PUT', body: JSON.stringify(body) }),
  coachData: cloudCoachData,
};

const storage = cloudEnabled ? cloudApi : localApi;
let modelCatalogRequest = null;
export const api = {
  ...storage,
  analyzeFoodText: (body) => request('/api/ai/analyze-text', { method: 'POST', body: JSON.stringify(body) }),
  analyzeFoodPhoto: (body) => request('/api/ai/analyze-food', { method: 'POST', body: JSON.stringify(body) }),
  refineFoodAnalysis: (body) => request('/api/ai/refine-food', { method: 'POST', body: JSON.stringify(body) }),
  parseFood: (text) => request('/api/quick-parse', { method: 'POST', body: JSON.stringify({ text }) }),
  testAiConnection: (body) => request('/api/ai/test', { method: 'POST', body: JSON.stringify(body) }),
  aiStatus: () => request('/api/ai/status'),
  // The curated catalog is static per deploy — fetch it once per page load.
  aiModels: () => (modelCatalogRequest ||= request('/api/ai/models').catch((error) => { modelCatalogRequest = null; throw error; })),
  coach: async (kind = 'daily', trigger = 'open') => {
    const snapshot = await storage.coachData();
    return request('/api/ai/coach', { method: 'POST', body: JSON.stringify({ kind, trigger, snapshot }) });
  },
};

