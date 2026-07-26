import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { aiStatus, analyzeCoach, analyzeFoodPhoto, analyzeFoodText, refineFoodAnalysis, testAiConnection } from './server/ai/index.mjs';
import { modelOptions } from './server/ai/model-router.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'nutrition.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1), calorie_goal REAL NOT NULL DEFAULT 2000,
    protein_goal REAL NOT NULL DEFAULT 160, fat_goal REAL NOT NULL DEFAULT 70,
    carbs_goal REAL NOT NULL DEFAULT 220, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS ai_user_settings (
    user_id TEXT PRIMARY KEY, provider TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS ai_coach_cache (
    user_id TEXT NOT NULL, kind TEXT NOT NULL, data_hash TEXT NOT NULL,
    result_json TEXT NOT NULL, generated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, kind)
  );
  CREATE TABLE IF NOT EXISTS ai_model_cache (
    user_id TEXT NOT NULL, task TEXT NOT NULL, model TEXT NOT NULL,
    success_count INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, task)
  );
  CREATE TABLE IF NOT EXISTS food_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, entry_date TEXT NOT NULL, name TEXT NOT NULL,
    meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast','lunch','dinner','snack')),
    weight REAL NOT NULL DEFAULT 0, calories REAL NOT NULL DEFAULT 0,
    protein REAL NOT NULL DEFAULT 0, fat REAL NOT NULL DEFAULT 0, carbs REAL NOT NULL DEFAULT 0,
    photo TEXT, ai_status TEXT NOT NULL DEFAULT 'manual',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_food_date ON food_entries(entry_date);
  CREATE TABLE IF NOT EXISTS weight_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, entry_date TEXT NOT NULL, weight REAL NOT NULL,
    comment TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_weight_date ON weight_entries(entry_date);
  INSERT OR IGNORE INTO settings (id) VALUES (1);
`);

for (const statement of [
  "ALTER TABLE settings ADD COLUMN ai_provider TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE settings ADD COLUMN ai_api_key TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE settings ADD COLUMN ai_model TEXT NOT NULL DEFAULT ''",
]) { try { db.exec(statement); } catch {} }
db.prepare("UPDATE ai_user_settings SET provider='openrouter',api_key='',model='auto' WHERE provider<>'openrouter'").run();

const json = (response, status, payload) => {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
};

const readBody = (request) => new Promise((resolve, reject) => {
  let body = '';
  let settled = false;
  // Rejecting alone does not stop the stream: without destroying the request the
  // data handler keeps buffering the rest of an oversized upload into memory.
  const fail = (error) => { if (settled) return; settled = true; request.destroy(); reject(error); };
  request.on('data', (chunk) => {
    if (settled) return;
    body += chunk;
    if (body.length > 8_000_000) fail(new Error('Слишком большой файл'));
  });
  request.on('end', () => {
    if (settled) return;
    settled = true;
    try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error('Некорректный JSON')); }
  });
  request.on('error', fail);
});

// Accepts the value operators most often paste (…supabase.co, …/rest/v1, with or
// without a trailing slash) and always yields the bare project origin. Auth and
// REST paths are appended to this, so a leftover /rest/v1 breaks every call.
const supabaseBaseUrl = () => (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
  .trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

async function cloudUser(request) {
  const url = supabaseBaseUrl();
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return { id: 'local' };
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return null;
  const response = await fetch(url + '/auth/v1/user', { headers: { apikey: anonKey, Authorization: authorization } });
  if (!response.ok) return null;
  return response.json();
}

async function authorizeCloudRequest(request) {
  return Boolean(await cloudUser(request));
}

function routedAiConfig(userId, task, saved) {
  const cached = db.prepare('SELECT model,success_count FROM ai_model_cache WHERE user_id=? AND task=?').get(userId, task);
  return { provider: saved.provider, apiKey: saved.api_key, model: saved.model || 'auto', task, preferredModel: cached?.success_count >= 3 ? cached.model : null,
    onModelSuccess: (usedTask, model) => db.prepare(`INSERT INTO ai_model_cache (user_id,task,model,success_count,updated_at) VALUES (?,?,?,1,?)
      ON CONFLICT(user_id,task) DO UPDATE SET success_count=CASE WHEN ai_model_cache.model=excluded.model THEN ai_model_cache.success_count+1 ELSE 1 END,model=excluded.model,updated_at=excluded.updated_at`).run(userId, usedTask, model, Date.now()) };
}

const number = (value) => Math.max(0, Number(value) || 0);
const foodPayload = (body) => ({
  entry_date: String(body.entry_date || ''),
  name: String(body.name || '').trim(),
  meal_type: ['breakfast', 'lunch', 'dinner', 'snack'].includes(body.meal_type) ? body.meal_type : 'breakfast',
  weight: number(body.weight), calories: number(body.calories), protein: number(body.protein),
  fat: number(body.fat), carbs: number(body.carbs),
  photo: typeof body.photo === 'string' && body.photo.startsWith('data:image/') ? body.photo : null,
});

const hydrateFood = (food) => food;

const foodCatalog = [
  { name: 'Куриная грудка', aliases: ['курица', 'куриная грудка', 'грудка'], calories: 165, protein: 31, fat: 3.6, carbs: 0 },
  { name: 'Рис вареный', aliases: ['рис', 'рис вареный'], calories: 130, protein: 2.7, fat: 0.3, carbs: 28 },
  { name: 'Гречка вареная', aliases: ['гречка'], calories: 110, protein: 4.2, fat: 1.1, carbs: 21.3 },
  { name: 'Овсянка', aliases: ['овсянка', 'овсяная каша'], calories: 88, protein: 3, fat: 1.7, carbs: 15 },
  { name: 'Яйцо', aliases: ['яйцо', 'яйца'], calories: 155, protein: 13, fat: 11, carbs: 1.1 },
  { name: 'Творог 5%', aliases: ['творог'], calories: 121, protein: 17, fat: 5, carbs: 1.8 },
  { name: 'Банан', aliases: ['банан'], calories: 89, protein: 1.1, fat: 0.3, carbs: 23 },
  { name: 'Яблоко', aliases: ['яблоко'], calories: 52, protein: 0.3, fat: 0.2, carbs: 14 },
  { name: 'Картофель', aliases: ['картофель', 'картошка'], calories: 87, protein: 1.9, fat: 0.1, carbs: 20 },
  { name: 'Макароны вареные', aliases: ['макароны', 'паста'], calories: 131, protein: 5, fat: 1.1, carbs: 25 },
  { name: 'Лосось', aliases: ['лосось', 'семга'], calories: 208, protein: 20, fat: 13, carbs: 0 },
  { name: 'Хлеб', aliases: ['хлеб'], calories: 250, protein: 8, fat: 3, carbs: 49 },
  { name: 'Авокадо', aliases: ['авокадо'], calories: 160, protein: 2, fat: 15, carbs: 9 },
  { name: 'Огурец', aliases: ['огурец', 'огурцы'], calories: 15, protein: 0.7, fat: 0.1, carbs: 3.6 },
  { name: 'Помидор', aliases: ['помидор', 'помидоры', 'томат'], calories: 18, protein: 0.9, fat: 0.2, carbs: 3.9 },
];

const findCatalogFood = (input) => {
  const normalized = input.toLowerCase().replace(/[^а-яёa-z\s]/giu, ' ').replace(/\s+/g, ' ').trim();
  return foodCatalog.find((food) => food.aliases.some((alias) => normalized.includes(alias)));
};

const calculateFood = (food, weight) => {
  const factor = weight / 100;
  return { name: food.name, weight, calories: Math.round(food.calories * factor),
    protein: Number((food.protein * factor).toFixed(1)), fat: Number((food.fat * factor).toFixed(1)),
    carbs: Number((food.carbs * factor).toFixed(1)) };
};

const parseQuickFood = (text) => {
  const items = [];
  const pattern = /([а-яёa-z][а-яёa-z\s-]*?)\s*(\d+(?:[.,]\d+)?)\s*(?:гр|г|g)(?=\s|$)/giu;
  for (const match of text.matchAll(pattern)) {
    const catalogFood = findCatalogFood(match[1]);
    if (catalogFood) items.push(calculateFood(catalogFood, number(match[2].replace(',', '.'))));
  }
  return items;
};

const settingsQuery = db.prepare('SELECT * FROM settings WHERE id = 1');
const aiSettingsQuery = db.prepare('SELECT ai_provider provider, ai_api_key api_key, ai_model model FROM settings WHERE id = 1');
const totalsQuery = db.prepare(`SELECT COALESCE(SUM(calories),0) calories, COALESCE(SUM(protein),0) protein,
  COALESCE(SUM(fat),0) fat, COALESCE(SUM(carbs),0) carbs FROM food_entries WHERE entry_date=?`);

const shiftDate = (date, amount) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
};

const dashboardStats = (date) => {
  const dates = new Set(db.prepare('SELECT DISTINCT entry_date FROM food_entries WHERE entry_date<=? ORDER BY entry_date DESC').all(date).map((item) => item.entry_date));
  let streak = 0;
  let cursor = date;
  while (dates.has(cursor)) { streak += 1; cursor = shiftDate(cursor, -1); }
  const calories = db.prepare('SELECT COALESCE(SUM(calories),0) total FROM food_entries WHERE entry_date BETWEEN ? AND ?').get(shiftDate(date, -6), date).total;
  const latestWeight = db.prepare('SELECT weight,entry_date FROM weight_entries WHERE entry_date<=? ORDER BY entry_date DESC,id DESC LIMIT 1').get(date) || null;
  return { streak, average_calories_7d: Math.round(calories / 7), latest_weight: latestWeight };
};

const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
const average = (items, key) => items.length ? Math.round(items.reduce((sum, item) => sum + item[key], 0) / items.length) : 0;

function localCoachSnapshot() {
  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = shiftDate(endDate, -20);
  return {
    end_date: endDate,
    settings: settingsQuery.get(),
    foods: db.prepare('SELECT entry_date,name,meal_type,calories,protein,fat,carbs FROM food_entries WHERE entry_date BETWEEN ? AND ? ORDER BY entry_date').all(startDate, endDate),
    weights: db.prepare('SELECT entry_date,weight FROM weight_entries WHERE entry_date BETWEEN ? AND ? ORDER BY entry_date,id').all(startDate, endDate),
  };
}

function normalizeCoachSnapshot(input) {
  const endDate = validDate(input?.end_date) ? input.end_date : new Date().toISOString().slice(0, 10);
  const startDate = shiftDate(endDate, -20);
  const foods = Array.isArray(input?.foods) ? input.foods.slice(0, 1200).filter((item) => validDate(item.entry_date) && item.entry_date >= startDate && item.entry_date <= endDate).map((item) => ({
    entry_date: item.entry_date, name: String(item.name || '').slice(0, 100),
    meal_type: ['breakfast','lunch','dinner','snack'].includes(item.meal_type) ? item.meal_type : 'snack',
    calories: number(item.calories), protein: number(item.protein), fat: number(item.fat), carbs: number(item.carbs),
  })) : [];
  const weights = Array.isArray(input?.weights) ? input.weights.slice(0, 100).filter((item) => validDate(item.entry_date) && item.entry_date >= startDate && item.entry_date <= endDate).map((item) => ({ entry_date: item.entry_date, weight: number(item.weight) })).filter((item) => item.weight > 0).sort((a,b) => a.entry_date.localeCompare(b.entry_date)) : [];
  const settings = input?.settings || {};
  return { end_date: endDate, foods, weights, settings: { calorie_goal: number(settings.calorie_goal) || 2000, protein_goal: number(settings.protein_goal) || 160, fat_goal: number(settings.fat_goal) || 70, carbs_goal: number(settings.carbs_goal) || 220 } };
}

function buildCoachReport(snapshot) {
  const dailyMap = new Map();
  for (const food of snapshot.foods) {
    const day = dailyMap.get(food.entry_date) || { date: food.entry_date, calories: 0, protein: 0, fat: 0, carbs: 0, evening: 0, breakfastProtein: 0, names: [] };
    for (const key of ['calories','protein','fat','carbs']) day[key] += food[key];
    if (food.meal_type === 'dinner' || food.meal_type === 'snack') day.evening += food.calories;
    if (food.meal_type === 'breakfast') day.breakfastProtein += food.protein;
    day.names.push(food.name.toLowerCase()); dailyMap.set(food.entry_date, day);
  }
  const allDays = [...dailyMap.values()].sort((a,b) => a.date.localeCompare(b.date));
  const weekStart = shiftDate(snapshot.end_date, -6);
  const days = allDays.filter((day) => day.date >= weekStart && day.date <= snapshot.end_date);
  const goal = snapshot.settings;
  const weightWeek = snapshot.weights.filter((item) => item.entry_date >= weekStart && item.entry_date <= snapshot.end_date);
  const weightChange = weightWeek.length > 1 ? Number((weightWeek.at(-1).weight - weightWeek[0].weight).toFixed(1)) : null;
  const metrics = { filled_days: days.length, average_calories: average(days, 'calories'), average_protein: average(days, 'protein'), average_fat: average(days, 'fat'), average_carbs: average(days, 'carbs'), weight_change: weightChange };
  const patterns = [];
  if (days.length >= 3) {
    const lowProtein = days.filter((day) => day.protein < goal.protein_goal * .8).length;
    const highFat = days.filter((day) => day.fat > goal.fat_goal * 1.05).length;
    const highEvening = days.filter((day) => day.calories > 0 && day.evening / day.calories > .55).length;
    const withinCalories = days.filter((day) => day.calories <= goal.calorie_goal * 1.05).length;
    if (lowProtein / days.length >= .6) patterns.push(`Белок был ниже 80% цели в ${lowProtein} из ${days.length} заполненных дней.`);
    if (highFat / days.length > .5) patterns.push(`Жиры превышали цель в ${highFat} из ${days.length} заполненных дней.`);
    if (highEvening / days.length >= .5) patterns.push(`Более половины калорий приходилось на вечер в ${highEvening} из ${days.length} дней.`);
    if (withinCalories / days.length >= .8) patterns.push(`Калорийность была в пределах цели в ${withinCalories} из ${days.length} дней.`);
    const weekend = days.filter((day) => [0,6].includes(new Date(`${day.date}T12:00:00Z`).getUTCDay()));
    const weekdays = days.filter((day) => ![0,6].includes(new Date(`${day.date}T12:00:00Z`).getUTCDay()));
    if (weekend.length >= 2 && weekdays.length >= 3 && average(weekend, 'calories') > average(weekdays, 'calories') * 1.15) patterns.push('Средняя калорийность в выходные была заметно выше, чем в будни.');
  }
  const latestWeight = snapshot.weights.at(-1);
  const weightAge = latestWeight ? Math.round((new Date(`${snapshot.end_date}T12:00:00Z`) - new Date(`${latestWeight.entry_date}T12:00:00Z`)) / 86400000) : null;
  return { period: { from: weekStart, to: snapshot.end_date }, goals: goal, metrics, patterns: patterns.slice(0, 3), weight: { latest_date: latestWeight?.entry_date || null, days_since_update: weightAge } };
}

function dailyCoachAdvice(report, snapshot) {
  const today = snapshot.foods.filter((item) => item.entry_date === snapshot.end_date).reduce((sum, item) => ({ calories: sum.calories + item.calories, protein: sum.protein + item.protein, fat: sum.fat + item.fat }), { calories: 0, protein: 0, fat: 0 });
  const goals = snapshot.settings;
  if (report.weight.days_since_update === null || report.weight.days_since_update >= 14) return 'Вы давно не добавляли вес. Новая запись поможет точнее отслеживать прогресс.';
  if (today.fat >= goals.fat_goal * 1.05) return 'Сегодня жиров уже достаточно. Остальные приёмы пищи лучше сделать легче.';
  if (today.calories >= goals.calorie_goal * .5 && today.protein < goals.protein_goal * .4) return 'Сегодня белка заметно меньше цели. Можно добавить курицу, рыбу, яйца или творог.';
  if (report.patterns.some((item) => item.startsWith('Калорийность была в пределах цели'))) return 'Вы стабильно держите калорийность в пределах цели. Отличная последовательность.';
  return null;
}

function fallbackWeeklySummary(report) {
  if (report.metrics.filled_days < 3) return 'Пока недостаточно данных для анализа.';
  if (report.patterns[0]) return report.patterns[0];
  if (report.metrics.weight_change !== null) return `За неделю вес изменился на ${report.metrics.weight_change > 0 ? '+' : ''}${report.metrics.weight_change} кг.`;
  return 'Неделя выглядит ровно: выраженных закономерностей пока нет.';
}

async function handleApi(request, response, url) {
  const { method } = request;
  const pathname = url.pathname;
  if (method === 'GET' && pathname === '/api/client-config') {
    const config = { supabaseUrl: supabaseBaseUrl(), supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim() };
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return response.end(JSON.stringify(config));
  }
  if (method === 'GET' && pathname === '/api/health') return json(response, 200, { ok: true, storage: supabaseBaseUrl() ? 'cloud' : 'local', ai: aiStatus() });
  if (supabaseBaseUrl() && !await authorizeCloudRequest(request)) return json(response, 401, { error: 'Требуется авторизация' });
  if (method === 'GET' && pathname === '/api/ai/coach-data') return json(response, 200, localCoachSnapshot());
  if (method === 'GET' && pathname === '/api/ai/models') {
    return json(response, 200, { curated: modelOptions() });
  }
  if (method === 'POST' && pathname === '/api/ai/coach') {
    const body = await readBody(request);
    const kind = body.kind === 'weekly' ? 'weekly' : 'daily';
    const user = await cloudUser(request);
    const snapshot = normalizeCoachSnapshot(body.snapshot || localCoachSnapshot());
    const hash = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    const cached = db.prepare('SELECT data_hash,result_json,generated_at FROM ai_coach_cache WHERE user_id=? AND kind=?').get(user.id, kind);
    const maxAge = kind === 'weekly' ? 7 * 86400000 : 24 * 3600000;
    if (cached && body.trigger !== 'weight' && (cached.data_hash === hash || Date.now() - cached.generated_at < maxAge)) return json(response, 200, { ...JSON.parse(cached.result_json), cached: true });
    const report = buildCoachReport(snapshot);
    let result;
    if (kind === 'daily') result = { kind, advice: dailyCoachAdvice(report, snapshot), generated_at: new Date().toISOString() };
    else {
      let summary = fallbackWeeklySummary(report);
      if (report.metrics.filled_days >= 3) {
        const saved = db.prepare('SELECT provider,api_key,model FROM ai_user_settings WHERE user_id=?').get(user.id) || {};
        try { summary = (await analyzeCoach(report, routedAiConfig(user.id, kind === 'weekly' ? 'weekly_analysis' : 'coach', saved)))?.summary || summary; } catch (error) { console.warn('AI Coach fallback:', error.message); }
      }
      result = { kind, metrics: report.metrics, patterns: report.patterns, summary, period: report.period, generated_at: new Date().toISOString() };
    }
    db.prepare('INSERT INTO ai_coach_cache (user_id,kind,data_hash,result_json,generated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id,kind) DO UPDATE SET data_hash=excluded.data_hash,result_json=excluded.result_json,generated_at=excluded.generated_at').run(user.id, kind, hash, JSON.stringify(result), Date.now());
    return json(response, 200, { ...result, cached: false });
  }
  if (method === 'POST' && pathname === '/api/quick-add') {
    const body = await readBody(request);
    const entryDate = String(body.entry_date || '');
    const mealType = ['breakfast','lunch','dinner','snack'].includes(body.meal_type) ? body.meal_type : 'snack';
    const items = parseQuickFood(String(body.text || ''));
    if (!entryDate || !items.length) return json(response, 400, { error: 'Напишите продукт и вес, например: курица 200г рис 150г' });
    const insert = db.prepare(`INSERT INTO food_entries
      (entry_date,name,meal_type,weight,calories,protein,fat,carbs,ai_status) VALUES (?,?,?,?,?,?,?,?,?)`);
    const created = [];
    db.exec('BEGIN');
    try {
      for (const item of items) {
        const result = insert.run(entryDate,item.name,mealType,item.weight,item.calories,item.protein,item.fat,item.carbs,'quick');
        created.push(db.prepare('SELECT * FROM food_entries WHERE id=?').get(result.lastInsertRowid));
      }
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return json(response, 201, { foods: created });
  }
  if (method === 'POST' && pathname === '/api/quick-parse') {
    if (!await authorizeCloudRequest(request)) return json(response, 401, { error: 'Требуется авторизация' });
    const body = await readBody(request);
    const foods = parseQuickFood(String(body.text || ''));
    if (!foods.length) return json(response, 400, { error: 'Не удалось распознать продукты. Пример: курица 200г рис 150г' });
    return json(response, 200, { foods });
  }
  if (method === 'GET' && pathname === '/api/dashboard') {
    const date = url.searchParams.get('date');
    const foods = db.prepare('SELECT * FROM food_entries WHERE entry_date=? ORDER BY created_at DESC,id DESC').all(date).map(hydrateFood);
    return json(response, 200, { date, settings: settingsQuery.get(), totals: totalsQuery.get(date), stats: dashboardStats(date), foods });
  }
  if (method === 'POST' && pathname === '/api/foods') {
    const item = foodPayload(await readBody(request));
    if (!item.entry_date || !item.name) return json(response, 400, { error: 'Укажите дату и название блюда' });
    const result = db.prepare(`INSERT INTO food_entries
      (entry_date,name,meal_type,weight,calories,protein,fat,carbs,photo) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(item.entry_date,item.name,item.meal_type,item.weight,item.calories,item.protein,item.fat,item.carbs,item.photo);
    return json(response, 201, hydrateFood(db.prepare('SELECT * FROM food_entries WHERE id=?').get(result.lastInsertRowid)));
  }
  const foodMatch = pathname.match(/^\/api\/foods\/(\d+)$/);
  if (foodMatch && method === 'PUT') {
    const item = foodPayload(await readBody(request));
    if (!item.entry_date || !item.name) return json(response, 400, { error: 'Укажите дату и название блюда' });
    db.prepare(`UPDATE food_entries SET entry_date=?,name=?,meal_type=?,weight=?,calories=?,protein=?,fat=?,carbs=?,photo=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(item.entry_date,item.name,item.meal_type,item.weight,item.calories,item.protein,item.fat,item.carbs,item.photo,foodMatch[1]);
    return json(response, 200, hydrateFood(db.prepare('SELECT * FROM food_entries WHERE id=?').get(foodMatch[1])));
  }
  if (foodMatch && method === 'DELETE') {
    db.prepare('DELETE FROM food_entries WHERE id=?').run(foodMatch[1]);
    return json(response, 200, { ok: true });
  }
  if (method === 'GET' && pathname === '/api/days') {
    const days = db.prepare(`SELECT entry_date,ROUND(SUM(calories),1) calories,ROUND(SUM(protein),1) protein,
      ROUND(SUM(fat),1) fat,ROUND(SUM(carbs),1) carbs,COUNT(*) entries
      FROM food_entries GROUP BY entry_date ORDER BY entry_date DESC`).all();
    return json(response, 200, { days, settings: settingsQuery.get() });
  }
  if (method === 'GET' && pathname === '/api/weights') {
    return json(response, 200, db.prepare('SELECT * FROM weight_entries ORDER BY entry_date ASC,id ASC').all());
  }
  if (method === 'POST' && pathname === '/api/weights') {
    const body = await readBody(request);
    const entryDate = String(body.entry_date || '');
    const weight = number(body.weight);
    if (!entryDate || !weight) return json(response, 400, { error: 'Укажите дату и вес' });
    const result = db.prepare('INSERT INTO weight_entries (entry_date,weight,comment) VALUES (?,?,?)')
      .run(entryDate, weight, String(body.comment || '').trim());
    return json(response, 201, db.prepare('SELECT * FROM weight_entries WHERE id=?').get(result.lastInsertRowid));
  }
  const weightMatch = pathname.match(/^\/api\/weights\/(\d+)$/);
  if (weightMatch && method === 'DELETE') {
    db.prepare('DELETE FROM weight_entries WHERE id=?').run(weightMatch[1]);
    return json(response, 200, { ok: true });
  }
  if (method === 'GET' && pathname === '/api/settings') return json(response, 200, settingsQuery.get());
  if (method === 'PUT' && pathname === '/api/settings') {
    const body = await readBody(request);
    db.prepare(`UPDATE settings SET calorie_goal=?,protein_goal=?,fat_goal=?,carbs_goal=?,updated_at=CURRENT_TIMESTAMP WHERE id=1`)
      .run(number(body.calorie_goal),number(body.protein_goal),number(body.fat_goal),number(body.carbs_goal));
    return json(response, 200, settingsQuery.get());
  }
  if (method === 'GET' && pathname === '/api/ai/settings') {
    const user = await cloudUser(request);
    const row = db.prepare("SELECT provider, model, CASE WHEN api_key = '' THEN 0 ELSE 1 END AS has_key FROM ai_user_settings WHERE user_id=?").get(user.id);
    return json(response, 200, row || { provider: process.env.AI_PROVIDER || 'openrouter', model: process.env.OPENROUTER_MODEL || 'auto', has_key: 0 });
  }
  if (method === 'PUT' && pathname === '/api/ai/settings') {
    const user = await cloudUser(request);
    const body = await readBody(request);
    const provider = 'openrouter';
    const existingAi = db.prepare('SELECT provider, api_key FROM ai_user_settings WHERE user_id=?').get(user.id);
    const apiKey = body.api_key === undefined && existingAi?.provider === provider ? existingAi.api_key : String(body.api_key || '').trim();
    const model = String(body.model || (provider === 'openrouter' ? 'auto' : '')).trim();
    db.prepare("INSERT INTO ai_user_settings (user_id, provider, api_key, model, updated_at) VALUES (?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET provider=excluded.provider, api_key=excluded.api_key, model=excluded.model, updated_at=CURRENT_TIMESTAMP").run(user.id, provider, apiKey, model);
    const hasKey = Boolean(db.prepare('SELECT api_key FROM ai_user_settings WHERE user_id=?').get(user.id)?.api_key);
    return json(response, 200, { provider, model, has_key: hasKey });
  }
  if (method === 'POST' && pathname === '/api/ai/test') {
    if (!await authorizeCloudRequest(request)) return json(response, 401, { error: 'Требуется авторизация' });
    const body = await readBody(request);
    const user = await cloudUser(request);
    const saved = db.prepare('SELECT provider, api_key, model FROM ai_user_settings WHERE user_id=?').get(user.id) || {};
    try { return json(response, 200, await testAiConnection(routedAiConfig(user.id, 'connection_test', saved))); } catch (error) { return json(response, 503, { error: error.message }); }
  }
  if (method === 'POST' && pathname === '/api/ai/analyze-text') {
    if (!await authorizeCloudRequest(request)) return json(response, 401, { error: 'Требуется авторизация' });
    const body = await readBody(request);
    if (!String(body.text || '').trim()) return json(response, 400, { error: 'Опишите, что вы съели' });
    try {
      const user = await cloudUser(request);
      const saved = db.prepare('SELECT provider, api_key, model FROM ai_user_settings WHERE user_id=?').get(user.id) || {};
      const estimate = await analyzeFoodText(body.text, routedAiConfig(user.id, 'food_text', saved));
      return json(response, 200, { ...estimate, notice: 'Проверьте оценку AI перед сохранением' });
    } catch (error) { return json(response, 503, { error: error.message }); }
  }
  if (method === 'POST' && pathname === '/api/ai/analyze-food') {
    if (!await authorizeCloudRequest(request)) return json(response, 401, { error: 'Требуется авторизация' });
    const body = await readBody(request);
    if (typeof body.photo !== 'string' || !body.photo.startsWith('data:image/')) return json(response, 400, { error: 'Загрузите фотографию блюда' });
    try {
      const user = await cloudUser(request);
      const saved = db.prepare('SELECT provider, api_key, model FROM ai_user_settings WHERE user_id=?').get(user.id) || {};
      const estimate = await analyzeFoodPhoto(body.photo, routedAiConfig(user.id, 'food_photo', saved));
      return json(response, 200, { ...estimate, notice: 'Проверьте оценку AI перед сохранением' });
    } catch (error) { return json(response, 503, { error: error.message }); }
  }
  if (method === 'POST' && pathname === '/api/ai/refine-food') {
    if (!await authorizeCloudRequest(request)) return json(response, 401, { error: 'Требуется авторизация' });
    const body = await readBody(request);
    try {
      const user = await cloudUser(request);
      const saved = db.prepare('SELECT provider, api_key, model FROM ai_user_settings WHERE user_id=?').get(user.id) || {};
      const estimate = await refineFoodAnalysis(body, routedAiConfig(user.id, 'food_refinement', saved));
      return json(response, 200, { ...estimate, notice: 'Анализ обновлён с учётом уточнения' });
    } catch (error) { return json(response, 503, { error: error.message }); }
  }
  if (method === 'GET' && pathname === '/api/ai/status') return json(response, 200, aiStatus());
  return json(response, 404, { error: 'Маршрут не найден' });
}

const production = process.env.NODE_ENV === 'production';
let vite;
if (!production) {
  const { createServer } = await import('vite');
  vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
}

const server = http.createServer(async (request, response) => {
  try {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('Permissions-Policy', 'camera=(self), geolocation=(), microphone=()');
    response.setHeader('Content-Security-Policy', `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'${vite ? ' ws:' : ''} https://*.supabase.co https://openrouter.ai`);
    const url = new URL(request.url, `http://${request.headers.host}`);
    if (url.pathname.startsWith('/api/')) return await handleApi(request, response, url);
    if (vite) return vite.middlewares(request, response, () => json(response, 404, { error: 'Не найдено' }));
    const distRoot = path.resolve(root, 'dist');
    const requested = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const filePath = path.resolve(distRoot, requested);
    if (!filePath.startsWith(distRoot)) return json(response, 403, { error: 'Запрещено' });
    const target = fs.existsSync(filePath) && fs.statSync(filePath).isFile() ? filePath : path.join(distRoot, 'index.html');
    const types = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json' };
    response.writeHead(200, { 'Content-Type': `${types[path.extname(target)] || 'application/octet-stream'}; charset=utf-8` });
    fs.createReadStream(target).pipe(response);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) json(response, 500, { error: error.message || 'Ошибка сервера' });
  }
});

const port = Number(process.env.PORT) || 5173;
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => console.log(`FOODCAI — AI-powered Nutrition Tracker: http://${host}:${port}`));


