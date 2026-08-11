# ☁️ Cloud Vizual — AI-Assisted Visual Cloud Infrastructure Designer

> **Phase 1 Complete** — Visual Architecture Designer with FastAPI backend, PostgreSQL, and full test coverage.

---

## 📋 Project Overview

A visual cloud infrastructure design tool for designing, validating, saving, and exporting AWS architectures as provider-neutral JSON — the foundation for Terraform generation and AI analysis in later phases.

| Phase | Status | Description |
|-------|--------|-------------|
| **Phase 1** | ✅ Complete | Visual designer, REST API, PostgreSQL, tests |
| **Phase 2** | 🔜 Upcoming | Local AI (Ollama), Terraform generation, cost estimation |
| **Phase 3** | 🔜 Upcoming | AWS deployment, CI/CD, monitoring, security scanning |

---

## 🚀 Quick Start — Docker (Recommended)

> Starts frontend + backend + PostgreSQL in one command.

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running.

```bash
# 1. Clone the repo
git clone <your-repo-url>
cd code_vizual-main

# 2. Start all services
docker compose up
```

Then open **http://localhost:5173** in your browser.

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| API Docs | http://localhost:8000/docs |
| PostgreSQL | localhost:5432 |

To stop: `docker compose down`
To reset the database: `docker compose down -v`

---

## 🛠️ Local Development (Without Docker)

### Prerequisites

- Python 3.10+ (tested on 3.13)
- Node.js 20+
- PostgreSQL 16+ (or skip DB and use SQLite for local testing only)

---

### 1. Backend Setup

```bash
cd backend

# Install dependencies (no PostgreSQL driver needed for local dev/tests)
pip install -r requirements-dev.txt

# Set environment variable (use SQLite locally, or point to your PostgreSQL)
# For SQLite (easiest):
set DATABASE_URL=sqlite:///./cloudvizual.db       # Windows
export DATABASE_URL=sqlite:///./cloudvizual.db    # Mac/Linux

# Start the backend
uvicorn app.main:app --reload --port 8000
```

Backend runs at **http://localhost:8000**
Swagger docs at **http://localhost:8000/docs**

---

### 2. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Start the dev server
npm run dev
```

Frontend runs at **http://localhost:5173**

> **Note:** If the backend is not running, the frontend will show "Backend Offline" in the status bar but the canvas still works.

---

### 3. PostgreSQL Setup (Production-like local)

```bash
# Copy and configure environment
cp .env.example .env
# Edit .env and set your PostgreSQL credentials

# Run Alembic migrations
cd backend
alembic upgrade head
```

---

## 🧪 Running Tests

### Backend Tests (no PostgreSQL needed — uses SQLite)

```bash
cd backend
python -m pytest tests/ -v
```

Expected output:
```
21 passed in ~1.6s
```

### Frontend Tests

```bash
cd frontend
npm run test
```

Expected output:
```
16 passed (2 test files)
```

---

## 📁 Project Structure

```
code_vizual-main/
│
├── frontend/                    # React + Vite + TypeScript
│   ├── src/
│   │   ├── components/          # ResourceNode (canvas node component)
│   │   ├── services/            # API service classes
│   │   ├── store/               # Zustand state management
│   │   └── types/               # TypeScript types
│   ├── vitest.config.ts         # Frontend test config
│   └── package.json
│
├── backend/                     # FastAPI + SQLAlchemy + Python
│   ├── app/
│   │   ├── api/                 # Route handlers
│   │   │   ├── architecture.py  # Architecture CRUD + export + validate
│   │   │   ├── projects.py      # Project CRUD
│   │   │   └── providers.py     # Provider/region/resource info
│   │   ├── models/              # SQLAlchemy models
│   │   │   ├── project.py
│   │   │   └── architecture.py
│   │   ├── schemas/             # Pydantic validation schemas
│   │   ├── services/            # Business logic
│   │   ├── providers/           # AWS provider abstraction
│   │   └── database/            # SQLAlchemy session
│   ├── alembic/                 # Database migrations
│   ├── tests/                   # pytest test suite
│   ├── requirements.txt         # Production (includes psycopg2)
│   └── requirements-dev.txt     # Local dev/testing (SQLite, no PostgreSQL driver)
│
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 🔌 API Endpoints

### Projects
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/projects` | Create a project |
| `GET` | `/api/projects` | List all projects |
| `GET` | `/api/projects/{id}` | Get a project |
| `DELETE` | `/api/projects/{id}` | Delete a project |

### Architectures
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/projects/{id}/architectures` | Create architecture |
| `GET` | `/api/projects/{id}/architectures` | List architectures |
| `GET` | `/api/architectures/{id}` | Get architecture |
| `PUT` | `/api/architectures/{id}` | Update architecture |
| `DELETE` | `/api/architectures/{id}` | Delete architecture |
| `GET` | `/api/architectures/{id}/export` | Export architecture JSON |
| `POST` | `/api/architectures/{id}/validate` | Validate architecture |

### Providers
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/providers` | List cloud providers |
| `GET` | `/api/providers/{provider}/regions` | Get regions |
| `GET` | `/api/providers/{provider}/resources` | Get resource types |

### Health
| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Backend health check |

---

## 🧱 Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript, Vite, React Flow, Zustand |
| Backend | Python, FastAPI, Pydantic v2 |
| Database | PostgreSQL (production), SQLite (local/tests) |
| ORM | SQLAlchemy 2.0 |
| Migrations | Alembic |
| Testing | pytest + httpx (backend), Vitest + Testing Library (frontend) |
| Container | Docker, Docker Compose |

---

## ⚙️ Environment Variables

Copy `.env.example` to `.env` and configure:

```env
# PostgreSQL (Docker default)
DATABASE_URL=postgresql://cloudvizual:cloudvizual@postgres:5432/cloudvizual

# Local SQLite (for local dev without PostgreSQL)
# DATABASE_URL=sqlite:///./cloudvizual.db
```

---

## 🐛 Troubleshooting

| Problem | Solution |
|---------|----------|
| `psycopg2-binary` fails on Python 3.13 | Use `requirements-dev.txt` for local dev (SQLite). Docker uses Python 3.12 which works fine. |
| Frontend shows "Backend Offline" | Start backend with `uvicorn app.main:app --reload --port 8000` |
| Port 5432 already in use | Stop local PostgreSQL: `net stop postgresql` (Windows) |
| Docker can't find `.env` | Make sure `.env` file exists in project root (copy from `.env.example`) |
