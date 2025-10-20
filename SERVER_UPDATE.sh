#!/bin/bash
# Server Update Script
# Run this on the server: bash SERVER_UPDATE.sh

echo "🔄 Updating Xanavi AmoCRM on server..."

cd ~/xanavi-amocrm

# Step 1: Stash local changes (chroma_db files)
echo "📦 Stashing local changes..."
git stash

# Step 2: Pull latest code
echo "⬇️  Pulling latest code..."
git pull origin main

# Step 3: Apply stash (restore local chroma_db)
echo "📤 Restoring local changes..."
git stash pop || echo "⚠️  No stash to pop (OK)"

# Step 4: Run database migration
echo "🗄️  Running database migration..."
source venv/bin/activate
python migrate_add_source_type.py

# Step 5: Rebuild frontend
echo "🏗️  Building frontend..."
cd frontend
npm run build
cd ..

# Step 6: Restart backend
echo "🔄 Restarting backend..."
pkill -f "python.*backend/main"
nohup python -m backend.main > backend.log 2>&1 &

echo ""
echo "✅ Update completed!"
echo ""
echo "📝 To verify:"
echo "  - Backend: curl http://localhost:8000/api/calls?page=1&limit=5"
echo "  - Audio: curl http://localhost:8000/api/calls/175/audio -I"
echo "  - Logs: tail -f backend.log"
