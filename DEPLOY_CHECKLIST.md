# Production Deployment Checklist

## ✅ Backend (Server: api.xanavi-ai.uz)

### 1. Database Migration:
```bash
cd ~/xanavi-amocrm
source venv/bin/activate
python migrate_add_source_type.py
```

### 2. Backend Restart:
```bash
pkill -f "python.*backend/main"
nohup python -m backend.main > backend.log 2>&1 &
```

### 3. Verify backend:
```bash
curl http://localhost:8000/api/calls/175/audio -I
# Should return: HTTP/1.1 200 OK
```

## ✅ Frontend (xanavi-ai.uz)

### 1. Environment:
Frontend avtomatik detect qiladi:
- Local: `http://localhost:8000/api`
- Production: `http://api.xanavi-ai.uz:8000/api`

### 2. Build frontend:
```bash
cd ~/xanavi-amocrm/frontend
npm run build
```

### 3. Nginx config (agar kerak bo'lsa):
```nginx
server {
    listen 80;
    server_name xanavi-ai.uz;
    
    # Frontend
    location / {
        root /path/to/frontend/dist;
        try_files $uri $uri/ /index.html;
    }
    
    # API Proxy (optional, if not using direct)
    location /api {
        proxy_pass http://api.xanavi-ai.uz:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

## 🧪 Testing

### Backend API:
```bash
# Test calls endpoint
curl http://api.xanavi-ai.uz:8000/api/calls?page=1&limit=5

# Test audio endpoint  
curl http://api.xanavi-ai.uz:8000/api/calls/175/audio -I
```

### Frontend:
1. Open browser: http://xanavi-ai.uz
2. Open console (F12)
3. Check log: `📡 API Base URL: http://api.xanavi-ai.uz:8000/api`
4. Open a call with audio
5. Check console: `🎵 Loading audio from: http://api.xanavi-ai.uz:8000/api/calls/175/audio`
6. Audio should play ✅

## 📝 Features Added Today

### 1. Instagram Direct Messages Integration ✅
- Faqat direct message'lar (comment'lar emas)
- `dialog.category == 'main'` filter
- Timestamp to'g'rilandi (message vaqti, analiz vaqti emas)

### 2. Audio Player Redesign ✅
- Yengilroq dizayn
- Tizim ranglariga mos
- Dark/Light mode support
- Hover animations

### 3. Bug Fixes ✅
- Instagram chat'lar audio playersiz
- Date validation (Invalid time value)
- Filter Active badge (search + time + columns)
- API URL dynamic detection

## 🔄 Future HTTPS Setup

Agar HTTPS kerak bo'lsa:

### Backend (.env):
```
CORS_ORIGINS=https://xanavi-ai.uz
```

### Frontend (services/api.js):
```javascript
// Change to:
API_BASE_URL = 'https://api.xanavi-ai.uz/api';
```

### Nginx SSL:
```bash
certbot --nginx -d xanavi-ai.uz -d api.xanavi-ai.uz
```
