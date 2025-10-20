# Audio Player Debug Uchun

## Server'da tekshirish:

### 1. Backend log'larni ko'rish:
```bash
# Server'da backend run qilganingizda console'ni kuzating
tail -f backend_logs.txt
```

### 2. Test audio endpoint:
```bash
# Biror call ID bilan test qiling (masalan 175)
curl -v http://localhost:8000/api/calls/175/audio
```

### 3. Database'da audio URL'larni tekshirish:
```bash
sqlite3 main.db "SELECT id, amocrm_lead_id, audio_url, source_type FROM calls WHERE audio_url IS NOT NULL LIMIT 5;"
```

## Frontend'da tekshirish:

### 1. Browser console'ni oching (F12)
Quyidagi log'lar chiqishi kerak:
- `🎵 Loading audio from: http://...`
- `✅ Audio loaded successfully` YOKI
- `❌ Error loading audio: ...`

### 2. Network tab'ni tekshiring:
- `/api/calls/{id}/audio` request'ni toping
- Status code: 200 bo'lishi kerak
- Response size: > 0 bo'lishi kerak
- Headers'da `Content-Type: audio/mpeg` bo'lishi kerak

### 3. Environment variable tekshirish:
```bash
# .env faylda:
VITE_API_URL=http://YOUR_SERVER_IP:8000/api
```

## Umumiy muammolar:

### 1. CORS xatosi:
Backend'da CORS to'g'ri sozlangan (allow_origins=["*"])

### 2. 404 xatosi:
- Call'da audio_url NULL bo'lishi mumkin
- Instagram chat (audio yo'q)
- AmoCRM'dan audio o'chib ketgan

### 3. Timeout:
- Server sekin ishlayotgan
- AmoCRM API sekin javob bermoqda
- 30s timeout bor

### 4. Format xatosi:
- Backend barcha formatlarni qo'llab-quvvatlaydi: mp3, wav, ogg, webm, mp4, m4a
- MediaElement backend ishlatilmoqda (universal support)

## Test qilish:

1. **Local'da ishlashini tekshiring:**
```bash
cd ~/xanavi-amocrm
source venv/bin/activate
python -m backend.main
```

2. **Browser'da oching:**
```
http://localhost:3000/calls
```

3. **Biror call'ni oching va audio player'ni sinab ko'ring**

4. **Console'da log'larni tekshiring**

## Xatoliklar va echimlar:

| Xatolik | Sabab | Echim |
|---------|-------|-------|
| Faqat loading | Timeout/Network | Browser console va backend log'larni tekshiring |
| 404 Error | Audio topilmadi | Database'da audio_url bor-yo'qligini tekshiring |
| 403/401 Error | AmoCRM token | Token yangilang |
| CORS Error | Frontend URL | Backend CORS settings'ni tekshiring |
| Format Error | Noma'lum format | Backend qo'llab-quvvatlaydi |

