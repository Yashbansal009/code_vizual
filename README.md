# AI-Assisted Visual Cloud Infrastructure Designer & Terraform Generator

**Phase 2** — Visual Designer + Validation + Cost Estimation + Terraform Generation + Local AI

A BTech CSE minor project that lets you visually design AWS cloud architectures, validate them deterministically, estimate costs, generate Terraform, and optionally analyze with local AI (Ollama).

---

## Quick Start

```bash
docker compose up
```

Then open **http://localhost:5173**

> First run downloads Docker images and installs dependencies — takes ~2 minutes.

---

## Phase 2 Workflow

```
Design Architecture
      ↓
Save Architecture
      ↓
Validate (deterministic)
      ↓
Review Findings
      ↓
Estimate Cost (deterministic)
      ↓
Generate Terraform (deterministic)
      ↓
View / Copy / Export .tf files
      ↓
[Optional] AI Analysis with Ollama
      ↓
[Optional] Continue to Phase 3
```

---

## Services

| Service | URL | Description |
|---------|-----|-------------|
| Frontend | http://localhost:5173 | React visual designer |
| Backend API | http://localhost:8000 | FastAPI REST API |
| API Docs | http://localhost:8000/docs | Interactive Swagger UI |
| Database | localhost:5432 | PostgreSQL (internal) |

---

## Phase 2 Features

### Deterministic (no AI required)
- **Validate** — Runs 5 architecture rules (PUBLIC_DATABASE, PUBLIC_BUCKET, OPEN_SECURITY_GROUP, MISSING_SECURITY_GROUP, MISSING_BACKUP)
- **Cost Estimate** — Static AWS pricing model, clearly labelled as estimates
- **Terraform Generate** — Produces `main.tf`, `variables.tf`, `outputs.tf`, `providers.tf`, `versions.tf`
- **Terraform Export** — View, copy, or download all generated `.tf` files

### Optional AI (requires Ollama)
- **AI Analysis** — Security, reliability, scalability analysis
- **AI Recommendations** — Prioritized improvement suggestions
- **Natural Language → Architecture** — Describe an architecture in English; AI proposes it; you review and accept

---

## Optional: Ollama AI Setup

AI features are **optional**. All non-AI features work without Ollama.

1. Install Ollama: https://ollama.com
2. Pull a model:
   ```bash
   ollama pull qwen3:4b    # ~2.5GB, faster
   # OR
   ollama pull qwen3:14b   # ~9GB, better quality (preferred)
   ```
3. Ollama runs on your host machine; Docker connects to it automatically

**Model auto-selection:** `qwen3:14b` is preferred. Falls back to `qwen3:4b`.

---

## Environment Variables

Copy `.env.example` to `.env` and customize if needed:

```bash
cp .env.example .env
```

Key variables:
```env
DATABASE_URL=postgresql://cloudvizual:cloudvizual@postgres:5432/cloudvizual
OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_MODEL_PREFERENCE=auto
```

> **Note:** `.env` is not committed. `.env.example` is the configuration reference.

---

## Rebuild After Changes

```bash
docker compose up --build
```

---

## Running Tests

Tests run inside the backend container (SQLite in-memory, no PostgreSQL needed):

```bash
docker compose exec backend pytest tests/ -v
```

Or locally if you have Python dependencies:

```bash
cd backend
pytest tests/ -v
```

---

## Phase 2 API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/architectures/{id}/validate` | POST | Deterministic validation |
| `/api/architectures/{id}/cost` | GET | Cost estimate |
| `/api/architectures/{id}/terraform/generate` | POST | Generate Terraform |
| `/api/architectures/{id}/terraform` | GET | Get Terraform (read-only) |
| `/api/architectures/{id}/export` | GET | Export architecture JSON |
| `/api/ai/status` | GET | Check Ollama availability |
| `/api/ai/generate` | POST | Natural language → architecture proposal |
| `/api/architectures/{id}/ai/analyze` | POST | AI analysis (Ollama) |
| `/api/architectures/{id}/ai/recommendations` | POST | AI recommendations (Ollama) |

---

## Architecture JSON Format

### Infrastructure-only (Phase 1 compatible)
```json
{
  "version": "1.0",
  "provider": "aws",
  "region": "ap-south-1",
  "resources": [],
  "connections": []
}
```

### With optional application metadata (Phase 2)
```json
{
  "version": "1.0",
  "provider": "aws",
  "region": "ap-south-1",
  "application": {
    "name": "demo-app",
    "container_image": "123456789012.dkr.ecr.ap-south-1.amazonaws.com/demo-app:v1"
  },
  "resources": [],
  "connections": []
}
```

---

## What Phase 2 Does NOT Do

- ❌ `terraform apply` — no cloud deployment
- ❌ Automatic AWS resource creation
- ❌ ECR image building or pushing
- ❌ Kubernetes deployment
- ❌ CI/CD
- ❌ Paid AI APIs (uses local Ollama only)
- ❌ Mandatory Ollama (AI is optional)

These belong to Phase 3.

---

## Project Structure

```
code_vizual/
├── backend/
│   ├── app/
│   │   ├── api/          # FastAPI routes
│   │   ├── ai/           # Ollama AI integration
│   │   ├── cost/         # Cost estimation engine
│   │   ├── models/       # SQLAlchemy models
│   │   ├── providers/    # AWS provider definitions
│   │   ├── schemas/      # Pydantic schemas
│   │   ├── services/     # Business logic
│   │   ├── terraform/    # Terraform generator
│   │   └── validation/   # Deterministic validation rules
│   ├── tests/            # pytest tests
│   └── requirements.txt
├── frontend/
│   └── src/              # React + TypeScript
├── docker-compose.yml
├── .env.example
└── README.md
```
