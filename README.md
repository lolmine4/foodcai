<div align="center">

<img src="public/app-icon.svg" width="96" alt="FOODCAI" />

# FOODCAI

**AI-powered Nutrition Tracker**

Считайте калории и БЖУ по фото или описанию еды. Уточняйте результат обычными словами.

</div>

---

## Скриншоты

| Сегодня | Анализ AI | Прогресс |
|---|---|---|
| _screenshot placeholder_ | _screenshot placeholder_ | _screenshot placeholder_ |

## Возможности

- **Анализ фото** — сфотографируйте блюдо, AI распознает продукты, вес и КБЖУ
- **Быстрый ввод текстом** — «курица 200 г, рис 150 г»
- **Уточнение обычными словами** — «это индейка, а не курица», «готовили в аэрогриле», «тут две порции». Вес, порции и КБЖУ пересчитываются локально без запроса к AI
- **Дневник и история** — приёмы пищи, календарь, итоги дня
- **Прогресс веса** — график и журнал измерений
- **AI Coach** — короткая сводка за неделю
- **PWA** — устанавливается на телефон, работает офлайн для просмотра
- **Облачная синхронизация** — один аккаунт на всех устройствах через Supabase

## Требования

- Node.js 22+
- проект Supabase (для облачного режима)
- ключ OpenRouter (для AI; ручной учёт работает без него)

## Локальная разработка

```bash
npm install
cp .env.example .env   # заполните значения
npm run dev
```

Откройте `http://localhost:5173`. Сервер слушает `0.0.0.0`, поэтому в одной Wi-Fi
сети приложение доступно с телефона по `http://IP_КОМПЬЮТЕРА:5173`.

Production-проверка локально:

```bash
npm run build
NODE_ENV=production npm start
```

Health check: `GET /api/health`.

## Настройка OpenRouter

1. Получите ключ на <https://openrouter.ai/keys>.
2. Либо задайте `OPENROUTER_API_KEY` в `.env` (общий ключ для всех),
   либо вставьте ключ в **Настройки → AI** внутри приложения (ключ каждого
   пользователя хранится на сервере и не попадает в браузер).
3. Оставьте режим `Auto` — роутер сам подбирает модель и переключается на
   резервную при rate limit или недоступности.

Ключ никогда не возвращается фронтенду и отсутствует в production-бандле.

## Настройка Supabase

1. Создайте проект Supabase.
2. Выполните `supabase/schema.sql` в SQL Editor — он создаёт таблицы и включает
   RLS с политиками `auth.uid() = user_id`.
3. Заполните в `.env`:
   - `SUPABASE_URL=https://<project-ref>.supabase.co` (без `/rest/v1`)
   - `SUPABASE_ANON_KEY` — только публичный anon key
4. **Authentication → URL Configuration → Redirect URLs** — добавьте адреса,
   с которых открываете приложение:
   - `http://localhost:5173/**`
   - production-домен, например `https://foodcai.onrender.com/**`

Без шага 4 письма подтверждения будут вести на localhost.

## Деплой

FOODCAI — это Node-сервер (`server.mjs`), который отдаёт SPA и держит все
`/api/*` маршруты. Ключ OpenRouter остаётся на сервере.

### Render (рекомендуется)

`render.yaml` уже в репозитории. Подключите репозиторий как Blueprint, задайте
секреты в дашборде — `OPENROUTER_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`.

### Docker

```bash
docker build -t foodcai .
docker run -p 5173:5173 --env-file .env -v foodcai-data:/app/data foodcai
```

### Статические хосты

Vercel / Netlify / Cloudflare Pages могут отдавать только фронтенд — им нужен
отдельно развёрнутый Node-сервер для `/api/*`. Конфигурация с проксированием
лежит в `vercel.json` и `netlify.toml`. Подробности — в `DEPLOYMENT.md`.

## Переменные окружения

| Переменная | Обязательна | Назначение |
|---|---|---|
| `OPENROUTER_API_KEY` | для AI | Общий серверный ключ |
| `OPENROUTER_SITE_URL` | нет | `HTTP-Referer` для OpenRouter |
| `OPENROUTER_APP_NAME` | нет | По умолчанию `FOODCAI` |
| `SUPABASE_URL` | для облака | Базовый URL проекта |
| `SUPABASE_ANON_KEY` | для облака | Только anon key |
| `PORT` / `HOST` | нет | По умолчанию `5173` / `0.0.0.0` |

Никогда не задавайте `SUPABASE_SERVICE_ROLE_KEY` или `VITE_OPENROUTER_*`.

## PWA

Manifest — `public/manifest.webmanifest`, service worker — `public/sw.js`.
В production-сборке SW регистрируется автоматически. Для установки на телефон
нужен HTTPS-домен.

## AI

- Все ответы — строгий JSON, без markdown и рассуждений
- Промпты минимальны; уточнение переиспользует прошлый JSON и исходное фото
- Один запрос на уточнение; итоги пересчитываются локально
- Числовые правки (вес, порции, количество, КБЖУ, удаление) выполняются
  локально и не тратят токены
- Fallback-цепочки моделей описаны в `AI_RULES.md`

## Лицензия

MIT — см. [LICENSE](LICENSE).
