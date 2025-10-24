# Server Environment Setup

## 1️⃣ Create .env file on server

```bash
cd /root/xanavi-amocrm
nano .env
```

Paste the following (copy from `.env.production`):

```bash
# JWT Authentication (REQUIRED)
JWT_SECRET_KEY=c1996a47b0e40e8ba96740b3a418ec0ff4abde425bf0efabc5e8fb8f8c66b3a8
JWT_EXPIRATION_DAYS=7

# AI Service (REQUIRED)
GEMINI_API_KEY=AIzaSyBltbBfJdcuCb_RMYLWdIIiOvrAKjwGs3Y

# Environment (OPTIONAL)
ENV=production
PORT=8000
DEBUG=false

# Call Updater (OPTIONAL)
CALL_UPDATER_INTERVAL=900
```

Save: `Ctrl+O`, `Enter`, `Ctrl+X`

## 2️⃣ Verify .env loaded

```bash
source venv/bin/activate
python3 -c "from dotenv import load_dotenv; import os; load_dotenv(); print('JWT_SECRET_KEY:', os.getenv('JWT_SECRET_KEY')[:20]+'...'); print('GEMINI_API_KEY:', os.getenv('GEMINI_API_KEY')[:20]+'...')"
```

Should show:
```
JWT_SECRET_KEY: c1996a47b0e40e8ba96...
GEMINI_API_KEY: AIzaSyBltbBfJdcuCb_...
```

## 3️⃣ Restart backend

```bash
pkill -f "uvicorn.*backend.main"
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Or with PM2:
```bash
pm2 restart amocrm-backend
```

## ⚠️ Security Notes

- **NEVER commit `.env` to git** (it's in `.gitignore`)
- `.env.production` contains REAL keys - keep secure!
- JWT_SECRET_KEY should be 64 random hex characters
- In production, use different GEMINI_API_KEY per environment

## 🔧 Troubleshooting

**"GEMINI_API_KEY not configured"**
```bash
# Check if .env exists
ls -la .env

# Check content
cat .env | grep GEMINI_API_KEY
```

**"JWT decode error"**
```bash
# Verify JWT_SECRET_KEY matches in .env
cat .env | grep JWT_SECRET_KEY
```
