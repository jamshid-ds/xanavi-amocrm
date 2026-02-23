# Instagram Graph API — Полное руководство по настройке

## Общая архитектура

```
Пользователь пишет DM в бизнес-аккаунт
        |
Meta Webhook --> POST https://your-domain.com/api/ig/webhook
        |
Backend: парсит сообщение --> находит бота (по page_id)
        |
FlowExecutor (RAG + Variables + LLM) --> AI ответ
        |
Graph API: POST /{page-id}/messages --> ответ отправлен
```

**Что нужно:**
- Instagram Business/Creator аккаунт
- Facebook Page (привязанная к Instagram)
- Meta Developer App
- HTTPS webhook URL (через ngrok для разработки)

---

## ШАГ 1: Переключить Instagram на Professional аккаунт

> Если уже Business/Creator — пропустите этот шаг

1. Откройте приложение Instagram
2. **Профиль** → **Настройки** (⚙️)
3. **Тип аккаунта и инструменты** → **Переключиться на профессиональный аккаунт**
4. Выберите **Бизнес** или **Автор**
5. Выберите категорию (например, "IT компания" или "Магазин")
6. Введите контактную информацию (необязательно)
7. Готово — теперь у вас Professional аккаунт

---

## ШАГ 2: Создать Facebook Page и привязать к Instagram

### 2a. Создать Facebook Page (если нет)

1. Перейдите на `https://www.facebook.com/pages/create`
2. Введите **Название страницы** (например, "SOFT UZ")
3. Выберите **Категорию**
4. Нажмите **Создать**

### 2b. Привязать Instagram к Facebook Page

**Со стороны Instagram:**
1. Instagram → **Профиль** → **Редактировать профиль**
2. Выберите **Страницу** (Page)
3. Войдите в Facebook и выберите нужную Page

**Со стороны Facebook Page:**
1. Facebook Page → **Настройки** (Settings)
2. **Связанные аккаунты** (Linked Accounts) → **Instagram**
3. **Подключить** (Connect Account) → логин Instagram

> ВАЖНО: Нужно привязать С ОБЕИХ СТОРОН (двустороннее).
> После новой привязки может потребоваться до 24 часов, чтобы она отобразилась в API.

---

## ШАГ 3: Создать Meta Developer App

1. Перейдите на `https://developers.facebook.com/apps/`
2. Войдите через свой Facebook аккаунт
3. Нажмите **"Create App"** (Создать приложение)
4. Use case: выберите **"Other"**
5. App type: выберите **"Business"** (важно!)
6. Введите название приложения (например, "Instagram Bot")
7. Введите контактный email
8. **"Create App"** → подтвердите паролем Facebook

### Важные настройки

После создания приложения:

1. Перейдите в **Settings → Basic**
2. Запишите:
   - **App ID**: `123456789012345`
   - **App Secret**: нажмите "Show" → введите пароль → скопируйте

> App Secret НИКОГДА не должен быть во frontend-коде! Храните только в backend .env.

---

## ШАГ 4: Добавить Instagram Messaging product

1. App Dashboard → слева **"Add a Product"**
2. Найдите **"Instagram"** → нажмите **"Set Up"**
3. Слева появится раздел **Instagram**

---

## ШАГ 5: Получить Access Token

### Вариант A: Вечный Page Token (рекомендуется)

Это 3-шаговый процесс:

**Шаг 1: Получить Short-lived User Token**

1. Перейдите на `https://developers.facebook.com/tools/explorer/`
2. Вверху в выпадающем списке **Meta App** выберите ваше приложение
3. **"Get Token"** → **"Get User Access Token"**
4. Отметьте следующие разрешения:
   - `instagram_basic`
   - `instagram_manage_messages`
   - `pages_manage_metadata`
   - `pages_show_list`
   - `pages_messaging`
5. **"Generate Access Token"** → разрешите в диалоге Facebook
6. Скопируйте токен (действует 1 час)

**Шаг 2: Обменять на Long-lived User Token (60 дней)**

В терминале (или Postman):

```bash
curl -i -X GET "https://graph.facebook.com/v21.0/oauth/access_token?\
grant_type=fb_exchange_token&\
client_id=APP_ID&\
client_secret=APP_SECRET&\
fb_exchange_token=SHORT_LIVED_TOKEN"
```

- `APP_ID` — из шага 3
- `APP_SECRET` — из шага 3
- `SHORT_LIVED_TOKEN` — из Шага 1

Ответ:
```json
{
  "access_token": "EAABs...длинный_токен...",
  "token_type": "bearer",
  "expires_in": 5184000
}
```

**Шаг 3: Получить вечный Page Token**

Сначала получите User ID:
```bash
curl "https://graph.facebook.com/v21.0/me?access_token=LONG_LIVED_TOKEN"
# Ответ: {"name": "...", "id": "USER_ID"}
```

Затем получите Page Token:
```bash
curl "https://graph.facebook.com/v21.0/USER_ID/accounts?access_token=LONG_LIVED_TOKEN"
```

Ответ:
```json
{
  "data": [
    {
      "access_token": "EAABs...ВЕЧНЫЙ_PAGE_TOKEN...",
      "name": "SOFT UZ",
      "id": "PAGE_ID"
    }
  ]
}
```

> `access_token` — это ВЕЧНЫЙ Page Token. `id` — это PAGE_ID.

**Проверка:**
```bash
curl "https://graph.facebook.com/v21.0/debug_token?\
input_token=PAGE_TOKEN&\
access_token=APP_ID|APP_SECRET"
```

В ответе должно быть `"expires_at": 0` — это означает "никогда не истекает".

### Вариант B: System User Token (для корпоративных проектов)

1. `https://business.facebook.com/settings/` → **Users** → **System Users**
2. **Add** → введите имя → role: **Admin**
3. **Add Assets** → **Apps** → выберите ваше приложение → Full Control
4. **Add Assets** → **Pages** → выберите Facebook Page
5. **Generate New Token** → выберите разрешения → **Generate Token**
6. Скопируйте токен **СРАЗУ** — Meta больше его не покажет!

> System User токен тоже вечный, но не привязан к паролю конкретного человека.

---

## ШАГ 6: Найти Page ID и Instagram Business Account ID

### Page ID
Вариант A: поле `id` из Шага 5, Шаг 3
Вариант B: Facebook Page → About → прокрутите вниз → Page ID

### Instagram Business Account ID
```bash
curl "https://graph.facebook.com/v21.0/PAGE_ID?\
fields=instagram_business_account&\
access_token=PAGE_TOKEN"
```

Ответ:
```json
{
  "instagram_business_account": {"id": "17841405309211844"},
  "id": "PAGE_ID"
}
```

### Какой ID где используется?

| Операция | Какой ID |
|---|---|
| Отправка сообщений | **Page ID** (`POST /{PAGE_ID}/messages`) |
| В payload webhook | **IG Business Account ID** (`entry[].id`) |
| Подписка Page | **Page ID** (`POST /{PAGE_ID}/subscribed_apps`) |

---

## ШАГ 7: Настройка Ngrok (HTTPS для разработки)

Meta webhook принимает только HTTPS. Для разработки используем ngrok.

### 7a. Установка Ngrok

```bash
# macOS
brew install ngrok

# или скачайте с https://ngrok.com/download
```

### 7b. Регистрация в Ngrok

1. `https://ngrok.com` → Sign Up (бесплатно)
2. Dashboard → скопируйте **Your Authtoken**
3. В терминале:
```bash
ngrok config add-authtoken YOUR_AUTHTOKEN
```

### 7c. Получить бесплатный статический домен

1. Перейдите на `https://dashboard.ngrok.com/domains`
2. **Claim your free domain** → например: `soft-bot-dev.ngrok-free.app`

### 7d. Запуск туннеля

```bash
ngrok http --domain=soft-bot-dev.ngrok-free.app 8000
```

Теперь `https://soft-bot-dev.ngrok-free.app` → `http://localhost:8000`.

> **Debug UI**: `http://localhost:4040` — просмотр и повтор всех webhook запросов

### Лимиты бесплатного плана Ngrok:
- 20,000 запросов/месяц (достаточно для разработки)
- 1 статический домен
- Бессрочная сессия

---

## ШАГ 8: Настройка Webhook (Meta Developer Console)

### 8a. Ввести Webhook URL и Verify Token

1. App Dashboard → **Webhooks** (слева)
2. В выпадающем списке выберите **"Instagram"**
3. Нажмите **"Subscribe to this object"**
4. Введите:
   - **Callback URL**: `https://soft-bot-dev.ngrok-free.app/api/ig/webhook`
   - **Verify Token**: токен, сгенерированный нашим backend (возвращается при сохранении config)
5. Нажмите **"Verify and Save"**

Meta отправит GET запрос на ваш сервер:
```
GET /api/ig/webhook?hub.mode=subscribe&hub.verify_token=TOKEN&hub.challenge=CHALLENGE
```

Если сервер вернёт `CHALLENGE` — готово!

### 8b. Подписаться на поле `messages`

После настройки webhook нажмите кнопку **"Subscribe"** рядом с полем **messages**.

### 8c. Подписать Page на webhook (ЧАСТО ЗАБЫВАЮТ!)

Это важный шаг! В терминале:

```bash
curl -X POST "https://graph.facebook.com/v21.0/PAGE_ID/subscribed_apps?\
subscribed_fields=messages,messaging_postbacks&\
access_token=PAGE_TOKEN"
```

Ответ: `{"success": true}`

> Без этого шага webhook НИКОГДА не получит сообщения!

---

## ШАГ 9: Сохранить конфиг в наш backend

После запуска backend:

```bash
# Логин
TOKEN=$(curl -s -X POST https://your-domain/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"jns","password":"jns20252025"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

# Сохранить конфиг
curl -X POST https://your-domain/api/ig/config \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "bot_id": "861316f1-dfa0-42ac-a5d4-b307afe7f73c",
    "page_id": "YOUR_PAGE_ID",
    "access_token": "YOUR_NEVER_EXPIRING_PAGE_TOKEN",
    "app_secret": "YOUR_APP_SECRET",
    "webhook_verify_token": "ТОКЕН_КОТОРЫЙ_ВЫ_ВВЕЛИ_В_META_CONSOLE"
  }'
```

---

## ШАГ 10: Тестирование

### 10a. Симуляция (без Meta)

```bash
curl -X POST "https://your-domain/api/ig/simulate-webhook?\
bot_id=BOT_ID&sender_id=test123&text=Привет" \
  -H "Authorization: Bearer $TOKEN"
```

### 10b. Реальный тест (через Instagram)

1. С другого Instagram аккаунта (или тестового пользователя) отправьте DM в бизнес-аккаунт
2. Meta отправит webhook → backend примет → AI сгенерирует ответ → отправит через Graph API
3. Проверьте логи:
```bash
curl https://your-domain/api/ig/logs -H "Authorization: Bearer $TOKEN"
```

### 10c. Ngrok inspector

Откройте `http://localhost:4040` — увидите все webhook payload.

---

## Ограничения Dev Mode

В dev mode (без прохождения App Review):

| Что можно делать | Ограничение |
|---|---|
| Принимать webhook | Только от admin/developer/tester приложения |
| Отправлять сообщения | Только тестовым пользователям |
| Все API endpoint | Работают |
| Rate limit | 200/час (одинаково) |

### Добавить тестового пользователя:
1. App Dashboard → **App Roles** → **Roles**
2. **"Add People"** → добавьте Facebook аккаунт (Developer или Tester)
3. Приглашённый должен принять на `https://developers.facebook.com/requests/`

---

## App Review (для продакшна)

Чтобы открыть для всех пользователей, нужен review:

**Необходимые разрешения:**
- `instagram_manage_messages` — Advanced Access
- `pages_manage_metadata` — Advanced Access
- `pages_messaging` — Advanced Access

**Подготовка к review:**
1. **Скринкаст видео** — 30-60 сек, покажите работу бота
2. **Privacy Policy** — открытый URL (достаточно простой страницы)
3. **Human escalation** — должна быть функция "связаться с оператором"
4. **Чёткое описание** — "Автоматические ответы клиентам"

**Время ожидания:** 2-6 недель

---

## Важные ограничения

| Ограничение | Подробности |
|---|---|
| Бизнес НЕ МОЖЕТ писать первым | Только ответ на сообщение пользователя |
| 24-часовое окно | Ответить нужно в течение 24 часов после сообщения |
| HUMAN_AGENT tag | Продлевает до 7 дней, но только для ЧЕЛОВЕКА |
| 200 сообщений/час | Rate limit — при превышении пауза 1 час |
| DM рассылка НЕВОЗМОЖНА | Cold outreach через official API невозможен |
| Только Professional | Personal Instagram аккаунт не работает |

---

## Устранение неполадок (Troubleshooting)

| Проблема | Решение |
|---|---|
| Webhook verify не работает | Проверьте verify token, нужен HTTPS |
| Webhook не получает сообщения | Выполнили ли `POST /{PAGE_ID}/subscribed_apps`? |
| `Invalid OAuth access token` | Токен истёк — получите новый |
| `(#10) This message is sent outside...` | 24-часовое окно истекло |
| `(#4) Application request limit reached` | Лимит 200/час — подождите 1 час |
| `(#190) Error validating access token` | Токен устарел или отозван |
| Пустой массив `data` (accounts) | Добавьте разрешение `business_management` |
| IG аккаунт не виден в API | Подождите 24 часа, проверьте двустороннюю привязку |

---

## Полезные ссылки

| Ресурс | URL |
|---|---|
| Developer Dashboard | https://developers.facebook.com/apps/ |
| Graph API Explorer | https://developers.facebook.com/tools/explorer/ |
| Token Debugger | https://developers.facebook.com/tools/debug/accesstoken/ |
| Webhook Test | https://developers.facebook.com/tools/explorer/ |
| Meta Business Settings | https://business.facebook.com/settings/ |
| Ngrok Dashboard | https://dashboard.ngrok.com/ |
| Ngrok Inspector | http://localhost:4040 |

---

## Быстрый старт (Quick Start)

```
1. Instagram → Professional аккаунт ✓
2. Создать Facebook Page + привязать Instagram ✓
3. developers.facebook.com → Создать App (тип Business) ✓
4. Добавить Instagram product ✓
5. Graph API Explorer → получить Page Token ✓
6. Short → Long → Вечный токен ✓
7. Установить ngrok + статический домен ✓
8. Запустить Backend ✓
9. Отправить credentials в /api/ig/config ✓
10. Meta Console → ввести Webhook URL ✓
11. POST /{PAGE_ID}/subscribed_apps ✓
12. Отправить DM с другого аккаунта → тест ✓
```
