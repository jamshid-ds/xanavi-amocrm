# Xanavi AmoCRM Integration v1.0

AI-powered call transcription and field extraction system integrated with AmoCRM.

## Features

- **Automatic Call Fetching**: Retrieves new calls from AmoCRM every 15 minutes
- **AI Transcription**: Converts call audio to text with speaker labels using Google Gemini 2.5 Pro
- **Smart Field Extraction**: Dynamically extracts custom fields from call transcriptions
- **Real-time Sync**: Automatically syncs extracted data back to AmoCRM
- **React Dashboard**: Modern UI with filtering, column management, and real-time updates
- **Dynamic Column System**: Add custom extraction fields without code changes
- **Vector Search**: Semantic search across all calls using ChromaDB

## Tech Stack

### Backend
- **Python 3.10+** with FastAPI
- **Uvicorn** ASGI server
- **SQLite** database (main.db)
- **ChromaDB** for vector embeddings
- **Google Gemini 2.5 Pro** for AI processing
- **Pydantic** for data validation

### Frontend
- **React 18** with Vite
- **React Bootstrap** for UI components
- **React Router** for navigation
- **React Toastify** for notifications
- **React Date Range** for date filtering

### Integration
- **AmoCRM API v4** for leads, notes, and calls
- **JWT Authentication** for secure API access

## Project Structure

```
amocrm/
├── backend/
│   ├── __init__.py
│   ├── ai_service.py          # AI transcription & extraction
│   ├── amocrm_sync.py          # AmoCRM API integration
│   ├── call_updater.py         # Background call processor
│   ├── database.py             # Database layer
│   ├── main.py                 # FastAPI server
│   ├── schemas.py              # Pydantic models
│   └── vector_db.py            # Vector database for semantic search
├── frontend/
│   ├── src/
│   │   ├── app/                # React pages
│   │   ├── components/         # Shared components
│   │   ├── i18n/               # Internationalization
│   │   ├── routes/             # Route configuration
│   │   └── services/           # API services
│   ├── package.json
│   └── vite.config.js
├── main.db                     # Production database
├── init_clean_db.py            # Database initialization script
├── requirements.txt            # Python dependencies
├── .env                        # Environment variables (not in git)
└── README.md                   # This file
```

## Setup

### Prerequisites
- Python 3.10 or higher
- Node.js 18 or higher
- SQLite3
- Git

### 1. Clone Repository

```bash
git clone <repository-url>
cd amocrm
```

### 2. Backend Setup

```bash
# Create virtual environment
python3 -m venv venv

# Activate virtual environment
source venv/bin/activate  # Linux/Mac
# or
venv\Scripts\activate     # Windows

# Install dependencies
pip install -r requirements.txt
```

### 3. Environment Configuration

Create a `.env` file in the project root with the following variables:

```env
# AmoCRM Configuration
AMOCRM_CLIENT_ID=your_client_id
AMOCRM_CLIENT_SECRET=your_client_secret
REDIRECT_URI=your_redirect_uri
AMOCRM_ACCESS_TOKEN=your_access_token
AMOCRM_DOMAIN=your_subdomain

# Google Gemini AI
GEMINI_API_KEY=your_gemini_api_key

# Database
DATABASE_URL=sqlite:///main.db

# Server Configuration
SECRET_KEY=your_secret_key
ENV=development
PORT=5007

# API Configuration
WIDGET_API_KEY=optional-api-key
ADMIN_PANEL_URL=your_admin_url
OAUTH_HANDLER_URL=http://localhost:5008
```

### 4. Database

The project includes `main.db` with the complete database structure and data. If you need to recreate the database:

```bash
python init_clean_db.py
```

### 5. Frontend Setup

```bash
cd frontend
npm install --legacy-peer-deps
```

**Note:** The `--legacy-peer-deps` flag is required due to peer dependency conflicts with older packages (google-maps-react).

## Running the Application

### Development Mode

**Terminal 1 - Backend:**
```bash
source venv/bin/activate  # If not already activated
python -m backend.main
```

The backend will start on `http://localhost:5007`

**Terminal 2 - Frontend:**
```bash
cd frontend
npm run dev
```

The frontend will start on `http://localhost:5173`

### Production Mode

**Backend:**
```bash
uvicorn backend.main:app --host 0.0.0.0 --port 5007
```

**Frontend:**
```bash
cd frontend
npm run build
# Serve the dist/ folder with your web server
```

## API Endpoints

### Calls
- `GET /api/calls` - List calls with pagination and filtering
- `GET /api/calls/{id}` - Get single call details
- `POST /api/calls/reanalyze` - Reanalyze a call
- `DELETE /api/calls/{id}` - Delete a call

### Columns
- `GET /api/columns` - Get all dynamic columns
- `POST /api/columns` - Create new column
- `PUT /api/columns/{id}` - Update column
- `DELETE /api/columns/{id}` - Delete column

### Search
- `GET /api/search` - Semantic search across calls
- `GET /api/search/preview` - Preview search results

### AmoCRM Integration
- `POST /api/amocrm/sync` - Manual sync with AmoCRM
- `GET /api/amocrm/status` - Get sync status

## Architecture

### Background Call Processor (call_updater.py)
Runs every 15 minutes to:
1. Fetch new calls from AmoCRM
2. Download and transcribe audio files
3. Extract custom fields using AI
4. Sync results back to AmoCRM
5. Store embeddings in vector database

### AI Processing (ai_service.py)
- Uses Google Gemini 2.5 Pro for transcription and extraction
- Single API call for both transcription and field extraction
- Efficient token usage with optimized prompts
- Retry logic for failed API calls

### API Server (main.py)
- FastAPI REST API
- CORS enabled for frontend communication
- JWT authentication for protected endpoints
- WebSocket support for real-time updates

### Vector Database (vector_db.py)
- ChromaDB for semantic search
- Stores embeddings of call transcriptions
- Enables natural language search across all calls

### Frontend (React)
- Modern dashboard with filtering and search
- Dynamic column management
- Date range filtering
- Real-time updates via API polling
- Responsive design with Bootstrap

## Configuration

### Call Updater Interval
The background processor runs every 15 minutes by default. To change:
```env
CALL_UPDATER_INTERVAL=900  # seconds (900 = 15 minutes)
```

### AI Model Configuration
The system uses Google Gemini 2.5 Pro. To change the model, edit `ai_service.py`:
```python
model = genai.GenerativeModel('gemini-2.5-pro-002')
```

### AmoCRM Permissions
Required scopes for AmoCRM token:
- `crm` - Read/write leads and contacts
- `files` - Access call recordings
- `files_delete` - Optional
- `notifications` - Push notifications
- `push_notifications` - Real-time updates

## HTTPS Setup (Production)

For production deployment with SSL/HTTPS:

### 1. Install Nginx and Certbot

```bash
sudo apt update
sudo apt install nginx certbot python3-certbot-nginx -y
```

### 2. Copy Nginx Configuration

```bash
sudo cp nginx.conf /etc/nginx/sites-available/xanavi-ai
sudo ln -s /etc/nginx/sites-available/xanavi-ai /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

### 3. Update Cloudflare DNS

Set DNS to **DNS only** (disable proxy) for SSL certificate:
```
A    @           YOUR_SERVER_IP    DNS only
A    www         YOUR_SERVER_IP    DNS only
A    api         YOUR_SERVER_IP    DNS only
```

### 4. Install SSL Certificate

```bash
sudo certbot --nginx -d xanavi-ai.uz -d www.xanavi-ai.uz -d api.xanavi-ai.uz
```

### 5. Update Frontend Environment

```bash
cd frontend
nano .env
```

Set:
```env
VITE_API_URL=https://api.xanavi-ai.uz/api
```

Restart frontend:
```bash
pkill -f "vite"
npm run dev
```

### 6. Access

- **Frontend:** https://xanavi-ai.uz
- **Backend API:** https://api.xanavi-ai.uz/api

### 7. SSL Auto-Renewal

Certbot automatically renews certificates. Test renewal:
```bash
sudo certbot renew --dry-run
```

## Troubleshooting

### Backend won't start
- Verify Python version: `python3 --version` (should be 3.10+)
- Check if port 5007 is available: `lsof -i :5007`
- Verify .env file exists and has correct values
- Ensure database file exists: `ls -la main.db`

### Frontend won't start
- Verify Node.js version: `node --version` (should be 18+)
- Clear node_modules: `rm -rf node_modules && npm install`
- Check if port 5173 is available

### AI transcription failing
- Verify GEMINI_API_KEY in .env
- Check API quota: https://ai.google.dev/
- Review logs in backend console

### AmoCRM sync not working
- Verify AMOCRM_ACCESS_TOKEN is valid
- Check token expiration
- Ensure required scopes are granted

## Development

### Adding New Dynamic Columns
1. Go to frontend dashboard
2. Click "Columns" filter dropdown
3. Add new column with name and prompt
4. System will automatically extract this field for new calls

### Adding New API Endpoints
1. Add route in `backend/main.py`
2. Create corresponding service method if needed
3. Update frontend API service in `frontend/src/services/api.js`

## License

Private project for Xanavi.

## Support

For issues and questions, contact the development team.
