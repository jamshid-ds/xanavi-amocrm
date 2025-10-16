# Deployment Roadmap - Xanavi AmoCRM v1.0

## Maqsad
Loyihani serverga deploy qilish va GitHub orqali doimiy sync ushlab turish.

---

## 1. Loyihani Tozalash

### 1.1 O'chiriladigan Fayllar va Papkalar

#### Papkalar:
```bash
rm -rf automation/              # Automation scripts - hozircha kerak emas
rm -rf images/                  # Test images
rm -rf __pycache__/             # Python cache
rm -rf .DS_Store                # macOS files
```

#### Python Scriptlar (Root):
```bash
rm analyze_calls.py             # Analysis script
```

#### Backend Scripts:
```bash
rm backend/analyze_call_to_file.py    # Analysis script
rm backend/vector_db.py               # Not used
```

#### Test/Backup Fayllar:
```bash
rm calls.db                     # Empty database
rm example.json                 # Test JSON
```

#### Git History ichida o'chirilgan fayllar:
- `calls.db.archive` - already deleted ✓
- `calls.db.backup` - already deleted ✓
- `fetch_500_calls.py` - already deleted ✓
- `reanalyze_decisions.sh` - already deleted ✓
- `test_10_calls.sh` - already deleted ✓
- `backend/reanalyze_decisions.py` - already deleted ✓
- `backend/static_prompts.py` - already deleted ✓
- `README.md` - already deleted ✓

---

## 2. .gitignore Yangilash

```.gitignore
# Python
__pycache__/
*.py[cod]
*$py.class
*.so
.Python
venv/
env/
ENV/

# Environment
.env
.env.local
.env.production

# Database
*.db-journal
*.db-wal

# IDEs
.vscode/
.idea/
*.swp
*.swo
.claude/

# OS
.DS_Store
Thumbs.db

# Node
frontend/node_modules/
frontend/dist/
frontend/build/
frontend/.vite/

# Logs
*.log
npm-debug.log*

# Temporary
tmp/
temp/
*.tmp
```

---

## 3. Qoldirilgan Fayl Strukturasi

```
amocrm/
├── backend/
│   ├── __init__.py
│   ├── ai_service.py          # AI transcription & extraction
│   ├── amocrm_sync.py          # AmoCRM sync
│   ├── call_updater.py         # Background call processor
│   ├── database.py             # Database layer
│   ├── main.py                 # FastAPI server
│   └── schemas.py              # Pydantic models
├── frontend/
│   ├── src/                    # React app
│   ├── package.json
│   └── (all frontend files)
├── main.db                     # ★ Production database with data
├── init_clean_db.py            # DB structure creator
├── requirements.txt            # Python dependencies
├── .gitignore                  # Updated
└── README.md                   # New deployment guide

.env (siz qo'lda ko'chirasiz)   # Secrets - NOT in git
```

---

## 4. Git History Tozalash va Yangi Commit

### 4.1 Barcha o'zgarishlarni commit qilish
```bash
cd /Users/jamshid/Desktop/xanavi/amocrm

# Add all changes
git add -A

# Commit current state
git commit -m "Pre-cleanup: save current working state"
```

### 4.2 Keraksiz fayllarni o'chirish
```bash
# Remove directories
rm -rf automation/ images/ __pycache__

# Remove files
rm analyze_calls.py example.json calls.db .DS_Store
rm backend/analyze_call_to_file.py backend/vector_db.py

# Clean git-ignored files
git clean -fdX
```

### 4.3 Git history ni tozalash
```bash
# Backup current branch
git branch backup-old-history

# Remove git history
rm -rf .git

# Initialize fresh repository
git init

# Add all clean files
git add -A

# First clean commit
git commit -m "v1.0: Initial clean deployment

Features:
- AmoCRM call integration with transcription
- AI-powered field extraction (Gemini 2.5 Pro)
- Dynamic column system
- Real-time sync to AmoCRM
- React frontend with filtering and column management
- Background call processor (15min intervals)

Stack:
- Backend: Python FastAPI
- Frontend: React + Vite
- Database: SQLite
- AI: Google Gemini 2.5 Pro
- Integration: AmoCRM API v4"
```

---

## 5. GitHub Repository Setup

### 5.1 Private repo yaratish
```bash
# GitHub'da private repo yarating: xanavi-amocrm
# Then connect:

git remote add origin git@github.com:YOUR_USERNAME/xanavi-amocrm.git
git branch -M main
git push -u origin main
```

---

## 6. Server Deployment

### 6.1 Server Requirements
- Python 3.10+
- Node.js 18+
- SQLite3
- Git

### 6.2 Server Setup
```bash
# Clone repository
git clone git@github.com:YOUR_USERNAME/xanavi-amocrm.git
cd xanavi-amocrm

# Copy .env file (siz qo'lda)
# ... .env faylni server'ga ko'chiring ...

# Backend setup
python3 -m venv venv
source venv/bin/activate  # Linux/Mac
# or: venv\Scripts\activate  # Windows
pip install -r requirements.txt

# Copy database
# ... main.db faylni server'ga ko'chiring ...

# Install Python dependencies
source venv/bin/activate
pip install -r requirements.txt

# Install Frontend dependencies
cd frontend
npm install --legacy-peer-deps
cd ..

# Start services
# Backend (terminal 1):
source venv/bin/activate
python -m backend.main

# Frontend (terminal 2):
cd frontend && npm run dev
```

### 6.3 Production Run
```bash
# Backend with uvicorn
uvicorn backend.main:app --host 0.0.0.0 --port 8000

# Frontend production build (agar kerak bo'lsa)
cd frontend && npm run build
```

---

## 7. .env File Structure (.env.example yaratish)

```.env.example
# AmoCRM
AMOCRM_ACCESS_TOKEN=your_token_here
AMOCRM_DOMAIN=xanavi

# Gemini AI
GEMINI_API_KEY=your_gemini_key_here

# Server
CALL_UPDATER_INTERVAL=900
```

---

## 8. README.md yaratish

```markdown
# Xanavi AmoCRM Integration v1.0

AmoCRM call transcription and AI-powered field extraction system.

## Features
- Auto-fetch calls from AmoCRM every 15 minutes
- AI transcription with Gemini 2.5 Pro
- Dynamic field extraction
- Real-time sync back to AmoCRM
- React dashboard with filtering

## Tech Stack
- Backend: Python FastAPI
- Frontend: React + Vite
- Database: SQLite
- AI: Google Gemini 2.5 Pro

## Setup

### 1. Clone & Install
\`\`\`bash
git clone <repo>
cd amocrm

# Backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Frontend
cd frontend && npm install
\`\`\`

### 2. Configure .env
\`\`\`
AMOCRM_ACCESS_TOKEN=...
AMOCRM_DOMAIN=...
GEMINI_API_KEY=...
\`\`\`

### 3. Database
Database file: \`main.db\` (included with structure and data)

### 4. Run
\`\`\`bash
# Backend
./venv/bin/python backend/main.py

# Frontend (separate terminal)
cd frontend && npm run dev
\`\`\`

## API Endpoints
- GET /api/calls - List calls with filters
- GET /api/columns - Dynamic columns
- POST /api/columns - Create column
- And more...

## Architecture
- Call Updater: Background process (15min intervals)
- FastAPI: REST API server
- React: Dashboard UI
- SQLite: Data storage
- Gemini: AI processing
```

---

## 9. Deployment Checklist

### Pre-Deploy:
- [ ] Keraksiz fayllar o'chirildi
- [ ] .gitignore yangilandi
- [ ] Git history tozalandi
- [ ] Fresh commit yaratildi
- [ ] .env.example yaratildi
- [ ] README.md yaratildi

### GitHub:
- [ ] Private repo yaratildi
- [ ] Local repo GitHub'ga push qilindi
- [ ] Repo test qilindi (clone + run)

### Server:
- [ ] Python 3.10+ o'rnatildi
- [ ] Node.js 18+ o'rnatildi
- [ ] Repo clone qilindi
- [ ] .env file ko'chirildi
- [ ] main.db ko'chirildi
- [ ] Dependencies o'rnatildi
- [ ] Backend ishga tushdi
- [ ] Frontend ishga tushdi
- [ ] Test qilindi

---

## 10. Doimiy Sync (Continuous Deployment)

### Git Workflow:
```bash
# Local'da o'zgarishlar
git add .
git commit -m "Feature: description"
git push origin main

# Server'da yangilash
cd /path/to/amocrm
git pull origin main

# Restart services
# ... restart backend and frontend ...
```

### Auto-deploy script (optional):
```bash
#!/bin/bash
# deploy.sh

cd /path/to/amocrm
git pull origin main

# Restart backend
pkill -f "backend.main"
source venv/bin/activate
nohup python -m backend.main > backend.log 2>&1 &

# Restart frontend (if needed)
cd frontend
npm install --legacy-peer-deps  # if package.json changed
# ... restart dev server ...

echo "✅ Deployed successfully"
```

---

## Summary

1. **Tozalash**: automation/, test files o'chirish
2. **Git**: History tozalash, fresh commit
3. **GitHub**: Private repo, push
4. **Server**: Clone, .env + main.db ko'chirish, run
5. **Sync**: git pull → restart

Barcha qadamlar tayyor! Boshlaymanmi?
