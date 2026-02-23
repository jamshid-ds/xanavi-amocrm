# Instagram Graph API — To'liq O'rnatish Qo'llanma

## Umumiy ko'rinish

```
Instagram User DM yozadi
        |
Meta Webhook --> POST https://your-domain.com/api/ig/webhook
        |
Backend: parse message --> bot topiladi (page_id bo'yicha)
        |
FlowExecutor (RAG + Variables + LLM) --> AI javob
        |
Graph API: POST /{page-id}/messages --> javob yuboriladi
```

**Kerakli narsalar:**
- Instagram Business/Creator account
- Facebook Page (Instagram ga ulangan)
- Meta Developer App
- HTTPS webhook URL (ngrok orqali dev uchun)

---

## 1-QADAM: Instagram accountni Professional qilish

> Agar allaqachon Business/Creator bo'lsa — o'tkazib yuboring

1. Instagram ilovasini oching
2. **Profil** → **Sozlamalar** (⚙️)
3. **Hisob turi va vositalar** → **Professional hisobga o'tish**
4. **Biznes** yoki **Ijodkor** tanlang
5. Kategoriya tanlang (masalan, "IT kompaniya" yoki "Do'kon")
6. Kontakt ma'lumotlarini kiriting (ixtiyoriy)
7. Tayyor — endi Professional account

---

## 2-QADAM: Facebook Page yaratish va Instagram ga ulash

### 2a. Facebook Page yaratish (agar yo'q bo'lsa)

1. `https://www.facebook.com/pages/create` ga kiring
2. **Sahifa nomi** kiriting (masalan, "SOFT UZ")
3. **Kategoriya** tanlang
4. **Yaratish** tugmasini bosing

### 2b. Instagram ni Facebook Page ga ulash

**Instagram tomondan:**
1. Instagram → **Profil** → **Profilni tahrirlash**
2. **Sahifa** (Page) ni tanlang
3. Facebook ga kiring va Page ni tanlang

**Facebook Page tomondan:**
1. Facebook Page → **Sozlamalar** (Settings)
2. **Ulangan hisoblar** (Linked Accounts) → **Instagram**
3. **Ulanish** (Connect Account) → Instagram login

> MUHIM: Har ikkala tomondan ulash kerak (bidirectional).
> Yangi ulanish API da ko'rinishi uchun 24 soatgacha kutish mumkin.

---

## 3-QADAM: Meta Developer App yaratish

1. `https://developers.facebook.com/apps/` ga kiring
2. Facebook hisobingiz bilan login qiling
3. **"Create App"** (Ilova yaratish) tugmasini bosing
4. Use case: **"Other"** tanlang
5. App type: **"Business"** tanlang (muhim!)
6. App nomi kiriting (masalan, "Instagram Bot")
7. Contact email kiriting
8. **"Create App"** → Facebook parolingizni tasdiqlang

### Muhim sozlamalar

App yaratilgandan keyin:

1. **Settings → Basic** ga kiring
2. Yozib oling:
   - **App ID**: `123456789012345`
   - **App Secret**: "Show" bosing → parol kiriting → nusxalang

> App Secret hech qachon frontend kodda bo'lmasin! Faqat backend .env da saqlang.

---

## 4-QADAM: Instagram Messaging product qo'shish

1. App Dashboard → chapda **"Add a Product"**
2. **"Instagram"** toping → **"Set Up"** bosing
3. Chapda **Instagram** bo'limi paydo bo'ladi

---

## 5-QADAM: Access Token olish

### Variant A: Never-Expiring Page Token (tavsiya etiladi)

Bu 3 bosqichli jarayon:

**Bosqich 1: Short-lived User Token olish**

1. `https://developers.facebook.com/tools/explorer/` ga kiring
2. Yuqorida **Meta App** dropdown dan ilovangizni tanlang
3. **"Get Token"** → **"Get User Access Token"**
4. Quyidagi permissionlarni belgilang:
   - `instagram_basic`
   - `instagram_manage_messages`
   - `pages_manage_metadata`
   - `pages_show_list`
   - `pages_messaging`
5. **"Generate Access Token"** → Facebook login dialog da ruxsat bering
6. Token nusxalang (1 soat amal qiladi)

**Bosqich 2: Long-lived User Token ga almashtirish (60 kun)**

Terminalda (yoki Postman da):

```bash
curl -i -X GET "https://graph.facebook.com/v21.0/oauth/access_token?\
grant_type=fb_exchange_token&\
client_id=APP_ID&\
client_secret=APP_SECRET&\
fb_exchange_token=SHORT_LIVED_TOKEN"
```

- `APP_ID` — 3-qadamdan
- `APP_SECRET` — 3-qadamdan
- `SHORT_LIVED_TOKEN` — Bosqich 1 dan

Javob:
```json
{
  "access_token": "EAABs...uzun_token...",
  "token_type": "bearer",
  "expires_in": 5184000
}
```

**Bosqich 3: Never-expiring Page Token olish**

Avval User ID ni oling:
```bash
curl "https://graph.facebook.com/v21.0/me?access_token=LONG_LIVED_TOKEN"
# Javob: {"name": "...", "id": "USER_ID"}
```

Keyin Page Token oling:
```bash
curl "https://graph.facebook.com/v21.0/USER_ID/accounts?access_token=LONG_LIVED_TOKEN"
```

Javob:
```json
{
  "data": [
    {
      "access_token": "EAABs...PAGE_TOKEN_ABADIY...",
      "name": "SOFT UZ",
      "id": "PAGE_ID"
    }
  ]
}
```

> `access_token` — bu ABADIY Page Token. `id` — bu PAGE_ID.

**Tekshirish:**
```bash
curl "https://graph.facebook.com/v21.0/debug_token?\
input_token=PAGE_TOKEN&\
access_token=APP_ID|APP_SECRET"
```

Javobda `"expires_at": 0` bo'lishi kerak — bu "hech qachon tugamaydi" degani.

### Variant B: System User Token (korporativ uchun)

1. `https://business.facebook.com/settings/` → **Users** → **System Users**
2. **Add** → nom bering → role: **Admin**
3. **Add Assets** → **Apps** → ilovangizni tanlang → Full Control
4. **Add Assets** → **Pages** → Facebook Page ni tanlang
5. **Generate New Token** → permissions tanlang → **Generate Token**
6. Token ni **DARHOL** nusxalang — Meta boshqa ko'rsatmaydi!

> System User token ham abadiy, lekin u hech qanday odamning paroliga bog'liq emas.

---

## 6-QADAM: Page ID va Instagram Business Account ID topish

### Page ID
Variant A: 5-qadam, Bosqich 3 dagi `id` field
Variant B: Facebook Page → About → pastga scroll → Page ID

### Instagram Business Account ID
```bash
curl "https://graph.facebook.com/v21.0/PAGE_ID?\
fields=instagram_business_account&\
access_token=PAGE_TOKEN"
```

Javob:
```json
{
  "instagram_business_account": {"id": "17841405309211844"},
  "id": "PAGE_ID"
}
```

### Qaysi ID qayerda ishlatiladi?

| Operatsiya | Qaysi ID |
|---|---|
| Xabar yuborish | **Page ID** (`POST /{PAGE_ID}/messages`) |
| Webhook payload da | **IG Business Account ID** (`entry[].id`) |
| Page subscribe | **Page ID** (`POST /{PAGE_ID}/subscribed_apps`) |

---

## 7-QADAM: Ngrok o'rnatish (dev uchun HTTPS)

Meta webhook faqat HTTPS qabul qiladi. Dev uchun ngrok ishlatamiz.

### 7a. Ngrok o'rnatish

```bash
# macOS
brew install ngrok

# yoki https://ngrok.com/download dan yuklab oling
```

### 7b. Ngrok hisobga ro'yxatdan o'tish

1. `https://ngrok.com` → Sign Up (bepul)
2. Dashboard → **Your Authtoken** nusxalang
3. Terminal da:
```bash
ngrok config add-authtoken YOUR_AUTHTOKEN
```

### 7c. Bepul static domain olish

1. `https://dashboard.ngrok.com/domains` ga kiring
2. **Claim your free domain** → masalan: `soft-bot-dev.ngrok-free.app`

### 7d. Tunnel ishga tushirish

```bash
ngrok http --domain=soft-bot-dev.ngrok-free.app 8000
```

Endi `https://soft-bot-dev.ngrok-free.app` → `http://localhost:8000` ga yo'naltiriladi.

> **Debug UI**: `http://localhost:4040` — barcha webhook so'rovlarni ko'rish, qayta yuborish mumkin

### Ngrok bepul limit:
- 20,000 so'rov/oy (dev uchun yetarli)
- 1 ta static domain
- Muddatsiz session

---

## 8-QADAM: Webhook sozlash (Meta Developer Console)

### 8a. Webhook URL va Verify Token kiritish

1. App Dashboard → **Webhooks** (chapda)
2. Dropdown dan **"Instagram"** tanlang
3. **"Subscribe to this object"** bosing
4. Kiriting:
   - **Callback URL**: `https://soft-bot-dev.ngrok-free.app/api/ig/webhook`
   - **Verify Token**: bizning backend generatsiya qilgan token (config saqlanganda qaytarilgan)
5. **"Verify and Save"** bosing

Meta sizning serverga GET so'rov yuboradi:
```
GET /api/ig/webhook?hub.mode=subscribe&hub.verify_token=TOKEN&hub.challenge=CHALLENGE
```

Server `CHALLENGE` ni qaytarsa — tayyor!

### 8b. `messages` field ga subscribe

Webhook sozlanganidan keyin, **messages** field yonidagi **"Subscribe"** tugmasini bosing.

### 8c. Page ni subscribe qilish (KO'P UNUTILADI!)

Bu muhim qadam! Terminald:

```bash
curl -X POST "https://graph.facebook.com/v21.0/PAGE_ID/subscribed_apps?\
subscribed_fields=messages,messaging_postbacks&\
access_token=PAGE_TOKEN"
```

Javob: `{"success": true}`

> Bu qadamsiz webhook hech qachon xabar olmaydi!

---

## 9-QADAM: Bizning backend ga config kiritish

Backend ishga tushgandan keyin:

```bash
# Login
TOKEN=$(curl -s -X POST https://your-domain/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"jns","password":"jns20252025"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

# Config saqlash
curl -X POST https://your-domain/api/ig/config \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "bot_id": "861316f1-dfa0-42ac-a5d4-b307afe7f73c",
    "page_id": "YOUR_PAGE_ID",
    "access_token": "YOUR_NEVER_EXPIRING_PAGE_TOKEN",
    "app_secret": "YOUR_APP_SECRET",
    "webhook_verify_token": "META_CONSOLE_DA_KIRITGAN_TOKEN"
  }'
```

---

## 10-QADAM: Test qilish

### 10a. Simulate test (Meta siz)

```bash
curl -X POST "https://your-domain/api/ig/simulate-webhook?\
bot_id=BOT_ID&sender_id=test123&text=Salom" \
  -H "Authorization: Bearer $TOKEN"
```

### 10b. Haqiqiy test (Instagram dan)

1. Boshqa Instagram hisobdan (yoki test user) biznes hisobga DM yozing
2. Meta webhook yuboradi → backend qabul qiladi → AI javob beradi → Graph API orqali yuboriladi
3. Loglarni tekshiring:
```bash
curl https://your-domain/api/ig/logs -H "Authorization: Bearer $TOKEN"
```

### 10c. Ngrok inspector

`http://localhost:4040` oching — barcha webhook payload larni ko'rasiz.

---

## Dev Mode cheklovlar

Dev mode da (App Review dan o'tmasdan):

| Nimani qilsa bo'ladi | Cheklov |
|---|---|
| Webhook qabul qilish | Faqat app admin/developer/tester hisoblaridan |
| Xabar yuborish | Faqat test userlarga |
| Barcha API endpointlar | Ishlaydi |
| Rate limit | 200/soat (bir xil) |

### Test user qo'shish:
1. App Dashboard → **App Roles** → **Roles**
2. **"Add People"** → Facebook hisobni qo'shing (Developer yoki Tester)
3. Taklif qilingan odam `https://developers.facebook.com/requests/` dan qabul qilishi kerak

---

## App Review (production uchun)

Hamma uchun ochiq qilish uchun review kerak:

**Kerakli permissionlar:**
- `instagram_manage_messages` — Advanced Access
- `pages_manage_metadata` — Advanced Access
- `pages_messaging` — Advanced Access

**Review uchun tayyorlash:**
1. **Screencast video** — 30-60 sek, botning ishlashini ko'rsating
2. **Privacy Policy** — ochiq URL (oddiy sahifa yetarli)
3. **Human escalation** — "operator bilan bog'lanish" funksiyasi bo'lishi shart
4. **Clear description** — "Mijozlarga avtomatik javob berish uchun"

**Kutish muddati:** 2-6 hafta

---

## Muhim cheklovlar

| Cheklov | Tafsilot |
|---|---|
| Business birinchi yoza OLMAYDI | Faqat foydalanuvchi yozganda javob berish |
| 24-soat oyna | Foydalanuvchi yozganidan 24 soat ichida javob berish |
| HUMAN_AGENT tag | 7 kungacha uzaytiradi, lekin faqat ODAM javob bersa |
| 200 xabar/soat | Rate limit — oshirsa 1 soat pauza |
| DM Slide mumkin EMAS | Cold outreach — official API bilan imkonsiz |
| Faqat Professional | Personal Instagram account ishlamaydi |

---

## Xatoliklarni tuzatish (Troubleshooting)

| Muammo | Yechim |
|---|---|
| Webhook verify ishlamaydi | Verify token to'g'riligini tekshiring, HTTPS kerak |
| Webhook xabar kelmaydi | `POST /{PAGE_ID}/subscribed_apps` qildingizmi? |
| `Invalid OAuth access token` | Token muddati tugagan — yangi oling |
| `(#10) This message is sent outside...` | 24-soat oyna tugagan |
| `(#4) Application request limit reached` | 200/soat limit — 1 soat kutish |
| `(#190) Error validating access token` | Token eskirgan yoki bekor qilingan |
| Bo'sh `data` array (accounts) | `business_management` permission qo'shing |
| IG account API da ko'rinmaydi | 24 soat kutish, bidirectional ulash tekshiring |

---

## Foydali linklar

| Resurs | URL |
|---|---|
| Developer Dashboard | https://developers.facebook.com/apps/ |
| Graph API Explorer | https://developers.facebook.com/tools/explorer/ |
| Token Debugger | https://developers.facebook.com/tools/debug/accesstoken/ |
| Webhook Test | https://developers.facebook.com/tools/explorer/ |
| Meta Business Settings | https://business.facebook.com/settings/ |
| Ngrok Dashboard | https://dashboard.ngrok.com/ |
| Ngrok Inspector | http://localhost:4040 |

---

## Tezkor boshlash (Quick Start)

```
1. Instagram → Professional account ✓
2. Facebook Page yaratish + Instagram ulash ✓
3. developers.facebook.com → App yaratish (Business type) ✓
4. Instagram product qo'shish ✓
5. Graph API Explorer → Page Token olish ✓
6. Short → Long → Never-expiring token ✓
7. ngrok o'rnatish + static domain ✓
8. Backend ishga tushirish ✓
9. /api/ig/config ga credentials kiritish ✓
10. Meta Console → Webhook URL kiritish ✓
11. POST /{PAGE_ID}/subscribed_apps ✓
12. Boshqa hisobdan DM yozish → test ✓
```
