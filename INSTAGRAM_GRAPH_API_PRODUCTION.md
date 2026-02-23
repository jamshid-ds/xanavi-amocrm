# Instagram Graph API — Руководство по запуску в продакшн

## Общая архитектура

```
Пользователь пишет DM в @ahmadovv54
        |
Meta Webhook --> POST https://your-domain/api/ig/webhook
        |
Backend: парсит сообщение --> находит бота по ig_business_account_id
        |
chat_with_bot() (FlowExecutor + RAG + Variables + LLM) --> AI ответ
        |
Graph API: POST /{page-id}/messages --> ответ отправлен
```

## Текущее состояние

### ГОТОВО:
- [x] `backend/services/instagram_graph_client.py` — HTTP клиент Graph API
- [x] `backend/routers/instagram_graph.py` — 13 эндпоинтов (webhook, config, subscribe, logs, test)
- [x] `backend/database.py` — таблица `instagram_graph_config`
- [x] `backend/main.py` — роутер подключён
- [x] Meta Developer App создан ("soft ai bot", App ID: `3235832283382683`)
- [x] Instagram Professional аккаунт (@ahmadovv54)
- [x] Facebook Page ("Jamshid") подключена
- [x] Never-expiring Page Token получен
- [x] Webhook настроен и проверен (сообщения приходят)
- [x] Page подписана на events (messages, messaging_postbacks)
- [x] Instagram Tester добавлен (jamshid.axmadov)
- [x] `get_ai_response()` использует `chat_with_bot()` — тот же пайплайн что и ADB бот

### НУЖНО СДЕЛАТЬ:
- [ ] Починить ChromaDB (сейчас сломан, RAG зависает) — ВАЖНО
- [ ] Задеплоить на продакшн сервер (заменить ngrok на реальный домен)
- [ ] Реальный DM тест — проверить что AI ответ отправляется
- [ ] Frontend UI (опционально — пока работает через API)

---

## Шаг 1: Починить ChromaDB

ChromaDB сломан — RAG поиск зависает. Исправление:

```bash
ssh root@128.199.17.177
cd /root/xanavi-amocrm

# Бэкап сломанной БД
mv chroma_db chroma_db_broken_backup

# Рестарт бэкенда — создастся новая пустая ChromaDB
# Для работы RAG нужно перезалить документы через фронтенд
```

В коде уже добавлены защиты от краша:
- `vector_db.py`: `get_vector_db()` возвращает None если инициализация упала
- `vector_db.py`: `search_documents_by_bot()` обёрнут в try/except
- `execute.py`: `_auto_rag_search()` проверяет `if vdb is None: return ""`

Бот будет отвечать через Variables (цены, контакты) даже без RAG.

---

## Шаг 2: Деплой на продакшн сервер

### 2a. Загрузить код на сервер

```bash
ssh root@128.199.17.177
cd /root/xanavi-amocrm
git pull origin main
```

### 2b. Рестарт бэкенда

```bash
# Найти PID
lsof -i :8000 -t

# Убить и перезапустить
kill <PID>
nohup python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 &
```

---

## Шаг 3: Изменить Webhook URL на продакшн

1. Открыть https://developers.facebook.com/apps/3235832283382683/
2. Слева: "Instagram API" use case → **Webhooks**
3. **Select product**: Instagram
4. **Edit Callback URL**:
   - **Callback URL**: `https://xanavi-ai.uz/api/ig/webhook` (или ваш домен)
   - **Verify token**: не менять (сохранён в БД бэкенда)
5. **Verify and Save**

### Проверить подписки

На той же странице должны быть **Subscribed**:
- `messages` ✅
- `messaging_postbacks` ✅

---

## Шаг 4: Сохранить конфиг (продакшн)

```bash
# Логин
TOKEN=$(curl -s -X POST https://xanavi-ai.uz/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"jns","password":"jns20252025"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

# Сохранить конфиг
curl -X POST https://xanavi-ai.uz/api/ig/config \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "bot_id": "861316f1-dfa0-42ac-a5d4-b307afe7f73c",
    "page_id": "1010118212183590",
    "access_token": "EAAtZBZBOnNw5sBQxU1NZABW6j42B0c4I7WefceZAeWFJFx31ZA5bIaLyZCzrhx5DfLe8xWPIei1g8Udt8gqq9i4xqkhGeZBmq6NmzuZARefZCzNNkZAVjZCvxsztkGGXJ76M3vfxem8G0H891XC16lkKi1YQceF5gkC03mlBQDHIWzIceu5NY2mqZCGDoO3jZAe4vXbZBehkdu",
    "app_secret": "0036d0e2618df784c7805b6755ae3ba1"
  }'
```

В ответе будет `webhook_verify_token` — он должен совпадать с тем что в Meta Console.

---

## Шаг 5: Подписать Page на webhook

```bash
curl -X POST "https://xanavi-ai.uz/api/ig/subscribe?bot_id=861316f1-dfa0-42ac-a5d4-b307afe7f73c" \
  -H "Authorization: Bearer $TOKEN"
```

Ответ: `{"success": true}`

---

## Шаг 6: Тестирование

### 6a. Симуляция (без Instagram)

```bash
curl -X POST "https://xanavi-ai.uz/api/ig/simulate-webhook?bot_id=861316f1-dfa0-42ac-a5d4-b307afe7f73c&sender_id=test123&text=Salom" \
  -H "Authorization: Bearer $TOKEN"
```

Вернёт AI ответ, но не отправит в Instagram.

### 6b. Реальный DM тест

1. **jamshid.axmadov** пишет DM в **@ahmadovv54**
2. Бот автоматически отвечает
3. Проверить логи:
```bash
curl "https://xanavi-ai.uz/api/ig/logs" -H "Authorization: Bearer $TOKEN"
```

### 6c. Если ответ не приходит:

1. Проверить логи бэкенда:
```bash
tail -50 /tmp/backend.log
```

2. В логах должно быть `📩 Message from ...` — значит webhook приходит

3. Если `📩` есть но ответа нет — проблема в AI пайплайне. Должно быть `🤖 Generating...`

4. Если ничего нет — webhook не приходит:
   - Проверить Callback URL в Meta Console
   - Проверить что `messages` подписан
   - Проверить шаг 5 (subscribe)

---

## Важные параметры

| Параметр | Значение |
|---|---|
| Meta App ID | `3235832283382683` |
| Meta App Secret | `0036d0e2618df784c7805b6755ae3ba1` |
| Facebook Page ID | `1010118212183590` |
| IG Business Account ID | `17841446685768777` |
| Instagram аккаунт | `@ahmadovv54` |
| Facebook Page | `Jamshid` |
| Bot ID | `861316f1-dfa0-42ac-a5d4-b307afe7f73c` |
| Page Token | Never-expiring (expires_at: 0) |

---

## Ограничения Dev Mode

Сейчас приложение в **development mode**:
- Только **admin/developer/tester** приложения могут отправлять DM и получать ответы
- DM от других людей — webhook НЕ сработает
- Добавить тестера: https://developers.facebook.com/apps/3235832283382683/roles/roles/
- У тестера ОБЯЗАТЕЛЬНО должен быть **Facebook** аккаунт
- Instagram и Facebook должны быть связаны через **Accounts Center**

### Для продакшна (открыть для всех):
Нужно пройти App Review:
1. https://developers.facebook.com/apps/3235832283382683/review/
2. Запросить `instagram_manage_messages` — Advanced Access
3. Подготовить скринкаст видео (30-60 сек, показать работу бота)
4. Нужна страница Privacy Policy
5. Ожидание: 2-6 недель

---

## API эндпоинты

| Метод | URL | Auth | Назначение |
|---|---|---|---|
| GET | `/api/ig/webhook` | Нет | Meta verification challenge |
| POST | `/api/ig/webhook` | Нет | Приём сообщений от Meta |
| POST | `/api/ig/config` | Да | Сохранить credentials |
| GET | `/api/ig/config` | Да | Получить конфиг |
| GET | `/api/ig/status` | Да | Статус + rate limit |
| DELETE | `/api/ig/config` | Да | Удалить конфиг |
| POST | `/api/ig/subscribe` | Да | Подписать page на webhook |
| POST | `/api/ig/unsubscribe` | Да | Отписать от webhook |
| POST | `/api/ig/ice-breakers` | Да | Установить ice breaker вопросы |
| GET | `/api/ig/logs` | Да | Логи |
| POST | `/api/ig/logs/clear` | Да | Очистить логи |
| POST | `/api/ig/test-message` | Да | Тестовое сообщение |
| POST | `/api/ig/simulate-webhook` | Да | Симуляция webhook |

---

## Файлы

| Файл | Назначение |
|---|---|
| `backend/services/instagram_graph_client.py` | HTTP клиент Meta Graph API |
| `backend/routers/instagram_graph.py` | Webhook + API эндпоинты |
| `backend/database.py` | Таблица `instagram_graph_config` |
| `backend/vector_db.py` | Фикс краша ChromaDB |
| `backend/routers/execute.py` | Фикс RAG skip при сломанной ChromaDB |

---

## Устранение неполадок

| Проблема | Решение |
|---|---|
| Webhook verify не работает | Проверить verify token, нужен HTTPS |
| Webhook сообщения не приходят | Шаг 5 (subscribe) выполнен? |
| `📩` есть но ответа нет | ChromaDB проблема — шаг 1 |
| `Invalid OAuth access token` | Токен истёк — получить новый |
| `(#10) Outside messaging window` | 24-часовое окно истекло |
| `(#4) Rate limit` | Лимит 200/час — подождать 1 час |
| DM от других не работает | Dev mode — добавить тестера |
