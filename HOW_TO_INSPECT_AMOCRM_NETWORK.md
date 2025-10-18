# AmoCRM Frontend API Reverse Engineering Guide

## Muammo

AmoCRM web interfeysida Instagram message history ko'rinadi, lekin biz public API da topmadik. Demak, **frontend internal API** ishlatayotgan bo'lishi kerak!

---

## Browser DevTools bilan API Topish

### 1. Chrome DevTools ochish

1. **Chrome yoki Firefox** browserda AmoCRM ga kiring:
   ```
   https://xanavi.amocrm.ru/
   ```

2. **F12** bosing yoki right-click → **Inspect**

3. **Network** tabni oching

4. **Clear** (🚫) bosib, barcha eski requestlarni o'chirib tashlang

---

### 2. Instagram Chatni Ochish

1. AmoCRM interfeysida **Lead #20771325** ni oching:
   ```
   https://xanavi.amocrm.ru/leads/detail/20771325
   ```

2. Instagram chat widgetni/tabni oching (messagelar ko'rinadigan joy)

3. Messagelar yuklanayotganda, **Network tab**da yangi requestlar paydo bo'ladi

---

### 3. API Requestlarni Filterlash

Network tabda ko'p requestlar bo'ladi. Bizga kerak bo'lganlarini topish uchun:

#### Filtering:
- **XHR** filtrini yoqing (faqat API requestlar)
- Yoki **Fetch** filtrini
- Qidiruv maydoniga yozing:
  - `api`
  - `messages`
  - `chats`
  - `talks`
  - `history`
  - `conversation`

#### Qaysi requestlarni qidirish kerak:
- URL da `amojo.kommo.com` yoki `amocrm.ru/api/` bo'lganlar
- Status code 200 bo'lganlar
- Response da message content bo'lganlar

---

### 4. Request Detaillarini Ko'rish

Har bir requestga bosib, quyidagilarni yozib oling:

#### Headers tab:
```
Request URL: https://...
Request Method: GET yoki POST
```

#### Request Headers:
```
Authorization: Bearer ...
Content-Type: ...
X-Signature: ... (agar bor bo'lsa)
Date: ... (agar bor bo'lsa)
```

#### Query Parameters (agar bor bo'lsa):
```
?conversation_id=...
?lead_id=...
?limit=...
```

---

### 5. Response Ko'rish

**Preview** yoki **Response** tabda:
- JSON formatda message listni qidiring
- Message text, author, timestamp ko'rinadimi?

**Example qanday ko'rinishi mumkin:**
```json
{
  "messages": [
    {
      "id": "...",
      "text": "Salom, mahsulot haqida ma'lumot bera olasizmi?",
      "created_at": 1756984959,
      "author": "customer"
    }
  ]
}
```

---

## Topilgan API ni Test Qilish

### 6. Copy as cURL

Agar API request topsangiz:
1. Request ustiga **right-click**
2. **Copy** → **Copy as cURL**
3. Terminalda test qiling:

```bash
# Paste qilingan curl command
curl 'https://...' \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  ...
```

---

### 7. Python Scriptga O'tkazish

Agar curl ishlasa, Python scriptga o'girish:

```python
import requests
import os
from dotenv import load_dotenv

load_dotenv()

# Copy qilingan URL
url = "https://xanavi.amocrm.ru/api/v4/..."  # REAL URL

headers = {
    "Authorization": f"Bearer {os.getenv('AMOCRM_ACCESS_TOKEN')}",
    "Content-Type": "application/json"
}

# Agar query params bo'lsa
params = {
    "lead_id": 20771325,
    # ...
}

response = requests.get(url, headers=headers, params=params)
print(f"Status: {response.status_code}")
print(f"Response: {response.json()}")
```

---

## Qidiruv Strategiyasi

### Variant 1: Widget API
Instagram widget alohida API ishlatishi mumkin:
```
/api/v4/widgets/...
/api/v4/integrations/...
/api/v4/sources/{source_id}/messages
```

### Variant 2: Internal GraphQL
AmoCRM GraphQL ishlatishi mumkin:
```
/graphql
```
Query:
```graphql
query GetMessages($leadId: Int!) {
  lead(id: $leadId) {
    messages {
      id
      text
      createdAt
    }
  }
}
```

### Variant 3: WebSocket
Real-time messagelar WebSocket orqali kelishi mumkin:
```
wss://xanavi.amocrm.ru/...
```
(Network tabda **WS** filtrini yoqing)

### Variant 4: Embedded iframe
Instagram widget iframe ichida bo'lishi va alohida API ishlatishi mumkin:
- iframe contentiga kiring (agar mumkin bo'lsa)
- O'sha iframe ichida Network requestlarni ko'ring

---

## Muhim Nuanslar

### Authentication
Agar topilgan API **OAuth token bilan** ishlasa:
✅ Bizning `AMOCRM_ACCESS_TOKEN` ishlatishimiz mumkin

Agar **session cookie** yoki **CSRF token** kerak bo'lsa:
⚠️ Biroz murakkab, lekin ishlatish mumkin

Agar **X-Signature** (HMAC-SHA1) kerak bo'lsa:
❌ `channel_secret` kerak, biz topa olmaymiz

---

## Keyingi Qadamlar

1. ✅ **Hozir**: DevTools ochib, real requestlarni ko'ring
2. ✅ **Copy as cURL**: Topilgan requestni copy qiling
3. ✅ **Share with me**: URL, headers, response ko'rsating
4. ✅ **Men test qilaman**: Python scriptga o'girib, test qilaman

---

## Screenshot Olish

Agar yordam kerak bo'lsa, screenshot oling:

1. Network tabda request tanlang
2. **Headers** tab screenshot
3. **Preview/Response** tab screenshot
4. Menga yuboring

Yoki to'g'ridan-to'g'ri **Copy as cURL** qiling va paste qiling!

---

**Ready?** Endi browserda `https://xanavi.amocrm.ru/leads/detail/20771325` ochib, Network tabni monitoring qiling! 🔍

Men kutaman, qanday API requestlar topganingizni ko'rsating!
