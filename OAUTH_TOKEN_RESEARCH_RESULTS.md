# AmoCRM Instagram Message Retrieval Research Results

## Xulosa (Summary)

**OAuth token bilan Instagram messagelarni olish MUMKIN EMAS** ❌

AmoCRM ning built-in Instagram integratsiyasidan message matnlarini olish uchun **faqat 2 ta yo'l** bor:

### 1. Chats API (Channel Secret kerak)
- Endpoint: `https://amojo.kommo.com/v2/origin/custom/{scope_id}/chats/{conversation_id}/history`
- Authentication: **HMAC-SHA1 signature** (OAuth token emas!)
- Requirement: **channel_secret** (faqat custom integration uchun beriladi)
- ⚠️ **Muammo**: Sizning Instagram integratsiyangiz built-in type, custom emas. Shuning uchun channel_secret yo'q.

### 2. Webhooks (Faqat yangi messagelar uchun)
- Yangi message kelganda webhook trigger bo'ladi
- ⚠️ **Muammo**: Faqat real-time ishlaydi, historical messagelar uchun emas

---

## Test Natijalari

Biz barcha REST API v4 endpointlarni sinab ko'rdik:

| Endpoint | Status | Message Content? |
|----------|--------|------------------|
| `GET /api/v4/talks/{id}` | ✅ 200 | ❌ Yo'q (faqat metadata) |
| `GET /api/v4/talks/{id}/messages` | ❌ 404 | ❌ Endpoint mavjud emas |
| `GET /api/v4/talks/{id}/history` | ❌ 404 | ❌ Endpoint mavjud emas |
| `GET /api/v4/talks/{id}?with=messages` | ✅ 200 | ❌ Yo'q |
| `GET /api/v4/talks/{id}/notes` | ❌ 404 | ❌ Endpoint mavjud emas |
| `GET /api/v4/leads/{id}/notes` | ⚠️ 204 | ❌ Bo'sh (no content) |
| `GET /api/v4/events?filter[entity]=talk` | ✅ 200 | ❌ Yo'q (faqat status changes) |

---

## Rasmiy Hujjatlardan (Official Documentation)

### REST API v4 - Talks API
**Source**: https://www.amocrm.ru/developers/content/crm_platform/talks-api

> "there is no endpoint described for retrieving actual message text from talks"

Talks API faqat **conversation metadata** beradi:
- `talk_id`, `created_at`, `updated_at`
- `contact_id`, `lead_id`
- `origin` (instagram_business, telegram, etc.)
- `status`, `is_read`

**Message matni YO'Q** ❌

### Chats API - Message History
**Source**: https://developers.kommo.com/reference/chat-history

> "you **cannot use OAuth Bearer tokens** for the Chat History endpoint. Instead, you must use **HMAC-SHA1 signature authentication**"

**Required headers**:
```
Date: Thu, 01 Jan 2023 12:00:00 +0000
Content-Type: application/json
Content-MD5: <md5_hash_of_body>
X-Signature: <hmac_sha1_signature>
```

**X-Signature calculation**:
```
signature = HMAC-SHA1(channel_secret, "GET\n{date}\napplication/json\n{content_md5}\n{path}")
```

⚠️ **channel_secret kerak** - Bu faqat custom integration uchun beriladi!

---

## Built-in vs Custom Integration

### Built-in Instagram Integration (Sizniki)
- ✅ AmoCRM web interfeysida messagelar ko'rinadi
- ✅ OAuth token bilan `/api/v4/talks` metadata olish mumkin
- ❌ OAuth token bilan message content olish **MUMKIN EMAS**
- ❌ `channel_secret` yo'q
- ❌ Chats API ishlamaydi

### Custom Integration
- ✅ `channel_secret` beriladi
- ✅ Chats API bilan message content olish mumkin
- ⚠️ Faqat yangi messagelar uchun (eski messagelar ko'chirilmaydi)

---

## Sizning Vaziyatingiz

1. **Instagram integration**: Built-in (active emas)
2. **OAuth token**: ✅ Bor (`AMOCRM_ACCESS_TOKEN`)
3. **channel_secret**: ❌ Yo'q
4. **Historical messages**: AmoCRM web UI da ko'rinadi, lekin API orqali ololmaysiz

---

## Yechimlar (Solutions)

### ✅ Variant 1: Webhook Setup (Kelajakdagi messagelar uchun)
Webhook qo'yib, yangi kelgan messagelarni real-time saqlash:

```python
# Webhook endpoint yaratish kerak
@app.post("/webhook/instagram-messages")
def receive_instagram_message(data: dict):
    # Yangi message kelganda
    save_to_database(data)
```

**Afzalligi**: Official API, OAuth token
**Kamchiligi**: Faqat yangi messagelar, eski messagelar emas

### ⚠️ Variant 2: Custom Integration Aktivlashtirish
1. Instagram Business account bilan custom integration qo'shish
2. `channel_secret` olish
3. Chats API ishlatish

**Afzalligi**: Full API access
**Kamchiligi**:
- Historical messagelar ko'chirilmaydi
- Instagram built-in integration o'chirib, custom qo'yish kerak

### ⚠️ Variant 3: Browser Automation (Eski messagelar uchun)
Selenium bilan AmoCRM web interfeysidan messagelarni parsing qilish

**Afzalligi**: Historical messagelar olish mumkin
**Kamchiligi**: Official API emas, maintenance kerak

### ⚠️ Variant 4: Manual Export
AmoCRM support bilan bog'lanib, export so'rash

---

## Test Files

Barcha test natijalari saqlab qo'yilgan:

```
test_result_Get_single_talk_by_ID.json          # Talk metadata
test_result_Get_talk_with_embedded_messages.json  # Same as above
test_result_Get_lead_with_embedded_notes.json   # Lead info, no messages
test_result_Get_events_for_talk.json            # Only status events
```

---

## Yakuniy Javob

**Siz so'ragan narsa**: "official token bilan bo'lishi kerak"

**Haqiqat**: AmoCRM ning built-in Instagram integration uchun **OAuth token bilan message content olish API YO'Q**.

AmoCRM da 2 xil API bor:
1. **REST API v4** - OAuth token ishlaydi, lekin **message content yo'q**
2. **Chats API** - Message content bor, lekin **OAuth token ishlamaydi** (HMAC-SHA1 kerak)

Va Chats API faqat **custom integration** uchun ishlaydi. Built-in Instagram integration uchun `channel_secret` berilmaydi.

---

## Tavsiya

Agar **yangi kelayotgan messagelarni** saqlash kerak bo'lsa:
→ **Webhook setup** qiling (rasmiy yo'l, OAuth token bilan ishlaydi)

Agar **eski (historical) messagelarni** olish kerak bo'lsa:
→ AmoCRM support bilan bog'laning yoki Selenium scraping qiling

---

## Resources

- REST API v4 Talks: https://www.amocrm.ru/developers/content/crm_platform/talks-api
- Chats API History: https://developers.kommo.com/reference/chat-history
- OAuth Tokens: https://developers.kommo.com/docs/oauth-20
- Webhooks: https://developers.kommo.com/docs/webhooks

---

**Generated**: 2025-10-17
**Test Script**: `/Users/jamshid/Desktop/xanavi/amocrm/test_talk_messages.py`
