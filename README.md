# AI-Assisted Visual Cloud Infrastructure Designer & Terraform Generator

**Phase 3** — Deployment Orchestration with Terraform Plan/Apply + Checkov Security Scanning + Long-Running Job Management

A BTech CSE minor project that lets you visually design AWS cloud architectures, validate them deterministically, estimate costs, generate Terraform, and optionally deploy infrastructure with explicit approval workflows.

---

## Quick Start

```bash
docker compose up
```

Then open **http://localhost:5173**

> First run downloads Docker images and installs dependencies — takes ~2-3 minutes.
> Later starts reuse the frontend dependencies and should start much faster. If
> `package.json` or `package-lock.json` changes, frontend dependencies are
> reinstalled automatically.
> 
> Application requires: Docker, Docker Compose. No local Python/Node/Terraform installation needed.

---

## Phase 3 Workflow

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
  [Choose Deployment Mode]
      ↓
      ├─→ Generate Only: View/Export .tf files
      │
      └─→ Deploy Infrastructure:
            ↓
         Run Security Scan (Checkov)
            ↓
         Review Findings (OPTIONAL: override if LOW/MEDIUM)
            ↓
         Run Terraform Plan (long-running, async)
            ↓
         Review Plan (to_create, to_modify, to_destroy)
            ↓
         EXPLICIT User Approval Required
            ↓
         Run Terraform Apply (long-running, async)
            ↓
         Infrastructure Created
            ↓
         View Outputs (Application URL, IDs, etc.)
```

---

## Services

| Service | URL | Description |
|---------|-----|-------------|
| Frontend | http://localhost:5173 | React visual designer |
| Backend API | http://localhost:8000 | FastAPI REST API |
| API Docs | http://localhost:8000/docs | Interactive Swagger UI |
| Database | localhost:5432 | PostgreSQL (internal) |
| Redis | localhost:6379 | Message broker for async tasks (internal) |
| Celery Worker | — | Long-running job executor (internal) |

---

## Phase 3 Features

### Deterministic (no AI required)
- **Validate** — Runs 5 architecture rules (validation unchanged from Phase 2)
- **Cost Estimate** — Region-aware AWS On-Demand estimates, checked 2026-11-12; assumes 730 hours/month and excludes taxes, data transfer, and discounts
- **Terraform Generate** — Produces `main.tf`, `variables.tf`, `outputs.tf`, `providers.tf`, `versions.tf` (generation unchanged from Phase 2)
- **Terraform Export** — View, copy, or download all generated `.tf` files

### Deployment (Phase 3 NEW)
- **Deployment Modes**
  - Generate Only: Generate Terraform files for later manual deployment
  - Generate + Deploy: Full workflow with AWS infrastructure provisioning

- **Security Scanning** (Checkov)
  - Automatic CRITICAL/HIGH finding detection
  - Block deployment if critical issues found
  - OPTIONAL: Override security findings if desired

- **Terraform Plan** (Long-Running)
  - Runs asynchronously via Celery
  - Shows resource changes: to_create, to_modify, to_destroy
  - User reviews plan output

- **Explicit Approval** (CRITICAL Security Feature)
  - Deployment NEVER proceeds without explicit user approval
  - Must review Terraform plan BEFORE approving
  - Must handle security findings BEFORE approving
  - Approval is recorded in audit log

- **Terraform Apply** (Long-Running)
  - Runs only after explicit approval
  - Asynchronous execution via Celery + Terraform container
  - Real-time status monitoring
  - Outputs captured (VPC IDs, Load Balancer URLs, App URLs, etc.)

- **Deployment Tracking**
  - Audit log of all actions
  - Deployment status machine (QUEUED → RUNNING → PLAN_READY → AWAITING_APPROVAL → APPLYING → COMPLETED)
  - Error tracking and rollback support

---

## AWS Deployment Configuration

### Credentials Setup

AWS credentials are **OPTIONAL** — they are only required for **Terraform Plan/Apply operations**.
- All Phase 1 & 2 features work without AWS credentials
- Architecture design, validation, cost estimation, Terraform generation all work without credentials

**Option 1: Environment Variables (Docker)**
```bash
# Copy .env.example to .env and set:
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
AWS_DEFAULT_REGION=ap-south-1

docker compose up
```

**Option 2: AWS CLI Credentials (Mount into Docker)**
```bash
# If you have AWS CLI configured on your host:
docker compose run -v ~/.aws:/root/.aws backend bash
```

**Option 3: IAM Role (AWS ECS/Lambda)**
If running in AWS, use IAM execution roles instead of embedding credentials.

### Credential Security

- ✅ Credentials NEVER hardcoded in source code
- ✅ Credentials NEVER stored in PostgreSQL database
- ✅ Credentials NOT exposed to frontend (API never returns them)
- ✅ Credentials only used by backend Celery workers for Terraform execution
- ✅ Each Terraform operation runs in isolated container workspace
- ✅ Terraform state files not persisted (fresh execution per deployment)

---

## Environment Variables

Copy `.env.example` to `.env` and customize if needed:

```bash
cp .env.example .env
```

Key variables:
```env
# Database
DATABASE_URL=postgresql://cloudvizual:cloudvizual@postgres:5432/cloudvizual

# Phase 2 — Optional Local AI (Ollama)
OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_MODEL_PREFERENCE=auto

# Phase 3 — AWS Deployment (Optional)
AWS_ACCESS_KEY_ID=your_access_key_here
AWS_SECRET_ACCESS_KEY=your_secret_access_key_here
AWS_DEFAULT_REGION=ap-south-1

# Redis for Celery
REDIS_URL=redis://redis:6379/0
```

---

### Ollama Local AI Setup (Optional)

CloudVisual features zero-data-leakage local AI architecture synthesis powered by Ollama.

1. **Install Ollama**: Download from [ollama.com](https://ollama.com).
2. **Pull a model** (supports Llama 3, Mistral, Qwen 2.5, DeepSeek, etc.):
   ```bash
   ollama pull llama3:8b
   # or
   ollama pull mistral
   # or
   ollama pull qwen2.5:7b
   ```
3. **Start Ollama**:
   ```bash
   ollama serve
   ```
4. CloudVisual will automatically detect your running Ollama instance at `http://localhost:11434` (or `http://host.docker.internal:11434` in Docker).
   - If Ollama is offline, the frontend will automatically use the built-in local heuristic parser as a fallback, so you are never blocked.

---

## Running Natively (Without Docker)

If you prefer running without Docker:

### 1. Frontend
```bash
cd frontend
cp .env.example .env     # Optional
npm install
npm run dev
```
Open **http://localhost:5173**

### 2. Backend
```bash
cd backend
python -m venv venv
# On Windows:
.\venv\Scripts\activate
# On Linux/macOS:
source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

---

## Phase 3 API Endpoints

### Deployment Management

```
POST   /api/architectures/{id}/deployments          - Create deployment
GET    /api/deployments/{id}                         - Get deployment status
GET    /api/architectures/{id}/deployments          - List deployments for architecture
```

### Terraform Generation & Validation

```
POST   /api/deployments/{id}/generate-terraform     - Generate Terraform files
GET    /api/terraform-generations/{id}              - Get Terraform generation details
```

### Security Scanning

```
POST   /api/deployments/{id}/security-scan          - Run Checkov security scan
GET    /api/deployments/{id}/security-scan-results  - Get scan results
```

### Terraform Planning

```
POST   /api/deployments/{id}/plan                   - Run Terraform plan
GET    /api/deployments/{id}/plan                   - Get plan results
```

### Approval & Application

```
POST   /api/deployments/{id}/approve                - Approve deployment (REQUIRED)
POST   /api/deployments/{id}/reject                 - Reject deployment
POST   /api/deployments/{id}/apply                  - Run Terraform apply (requires approval)
POST   /api/deployments/{id}/cancel                 - Cancel deployment
```

### Results & Outputs

```
GET    /api/deployments/{id}/outputs                - Get Terraform outputs after apply
```

---

## Phase 3 Technology Stack

- **Async Job Queue**: Celery 5.3.6 (task orchestration)
- **Message Broker**: Redis 7 (Celery backend)
- **Infrastructure Automation**: Terraform 1.10.5 (containerized)
- **Security Scanning**: Checkov 3.2.34 (policy-as-code)
- **AWS SDK**: boto3 (optional, for verification)
- **Database**: PostgreSQL 16 (audit logs, deployment tracking)

---

## Phase 3 Database Schema

Four new tables added (Alembic migration 0002_phase3_deployments):

1. **deployments** — One deployment per architecture (tracks workflow progress)
2. **terraform_generations** — Terraform files + validation results
3. **deployment_approvals** — Approval records (immutable audit trail)
4. **deployment_audit_logs** — Event log (all actions tracked)

No changes to existing Phase 1 & 2 tables.

---

## Testing Phase 3

### Backend Tests (pytest)
```bash
cd backend
pytest tests/test_deployments.py -v
```

### Integration Testing (Docker)
```bash
# Terminal 1: Start services
docker compose up

# Terminal 2: Test deployment workflow
curl -X POST http://localhost:8000/api/architectures/{id}/deployments \
  -H "Content-Type: application/json" \
  -d '{"mode": "generate_only"}'
```

---

## Deployment Safety Guarantees

🔒 **No Autonomous Deployment**
- Terraform APPLY never runs automatically
- Explicit user approval REQUIRED before any infrastructure changes

🔒 **No Credential Leakage**
- Credentials never stored in database
- Credentials never returned by API
- Credentials not exposed to frontend

🔒 **Audit Trail**
- All deployment actions logged
- Approval records immutable
- Terraform state per deployment (isolated)

🔒 **Rollback-Ready**
- Terraform state tracked per deployment
- `terraform destroy` available for emergency rollback
- Audit log shows who approved what and when

---

## Optional: Ollama AI Setup

AI features are **optional**. All Phase 3 features work without Ollama.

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

## Phase 1 & 2 Compatibility

✅ All Phase 1 & 2 features remain unchanged  
✅ Existing Architecture JSON schema fully backward-compatible  
✅ Phase 1 tests still pass (validation engine unchanged)  
✅ Phase 2 tests still pass (cost & Terraform generation unchanged)  
✅ Non-deployment workflows unaffected by Phase 3 infrastructure  

---

## Project Structure

```
cdvz/
├── backend/                      # FastAPI backend
│   ├── app/
│   │   ├── api/                  # REST endpoints
│   │   │   ├── architecture.py   # Phase 1/2
│   │   │   ├── deployments.py    # Phase 3 NEW
│   │   │   ├── projects.py
│   │   │   └── providers.py
│   │   ├── models/               # SQLAlchemy ORM
│   │   │   ├── architecture.py   # Phase 1/2
│   │   │   ├── deployment.py     # Phase 3 NEW
│   │   │   └── project.py
│   │   ├── services/             # Business logic
│   │   │   ├── architecture_service.py  # Phase 1/2
│   │   │   ├── deployment_service.py    # Phase 3 NEW
│   │   │   └── project_service.py
│   │   ├── terraform/            # Terraform generation & execution
│   │   │   ├── generator.py      # Phase 2 (unchanged)
│   │   │   ├── execution.py      # Phase 3 NEW (plan/apply)
│   │   │   ├── checkov_scanner.py # Phase 3 NEW (security)
│   │   │   ├── aws_resources.py
│   │   │   └── schemas.py
│   │   ├── validation/           # Deterministic rules
│   │   ├── cost/                 # Cost estimation
│   │   ├── ai/                   # Optional AI (Ollama)
│   │   ├── database/             # SQLAlchemy session
│   │   ├── celery_config.py      # Phase 3 NEW (async jobs)
│   │   ├── tasks.py              # Phase 3 NEW (celery tasks)
│   │   └── main.py               # FastAPI app
│   ├── alembic/
│   │   ├── versions/
│   │   │   ├── 0001_initial.py   # Phase 1 tables
│   │   │   └── 0002_phase3_deployments.py  # Phase 3 NEW
│   │   └── env.py
│   ├── tests/                    # pytest tests
│   ├── requirements.txt
│   └── ...
├── frontend/                     # React + TypeScript
│   ├── src/
│   │   ├── components/
│   │   │   ├── DeploymentPanel.tsx  # Phase 3 NEW
│   │   │   └── ResourceNode.tsx
│   │   ├── services/
│   │   │   └── api.ts           # API client (with Phase 3 methods)
│   │   ├── types/
│   │   │   └── index.ts         # TypeScript types (extended with Phase 3)
│   │   └── App.tsx
│   ├── package.json
│   └── ...
├── docker-compose.yml           # Services: postgres, redis, backend, celery-worker, frontend
├── .env.example                 # Environment template (with Phase 3 AWS vars)
├── README.md                    # This file (Phase 3 updated)
└── ...
```

---

## What's New in Phase 3

| Component | Phase 1/2 | Phase 3 |
|-----------|-----------|---------|
| Deployment Modes | N/A | Generate-Only, Generate+Deploy |
| Terraform Execution | ❌ Generation only | ✅ Plan + Apply (containerized) |
| Security Scanning | ❌ Not available | ✅ Checkov integration |
| Long-Running Jobs | ❌ Sync only | ✅ Celery + Redis |
| AWS Credentials | ❌ Not needed | ✅ Optional (for deployment) |
| Approval Workflow | ❌ Not needed | ✅ Explicit approval required |
| Audit Log | ❌ Not tracked | ✅ Full deployment audit trail |
| Infrastructure Monitoring | ❌ Not available | ✅ Real-time status updates |
| Output Capture | ❌ Not available | ✅ Terraform outputs tracked |

---

## Troubleshooting

### "Terraform not found" during deployment
→ Ensure terraform binary is installed in container. Docker Compose automatically downloads terraform on first run. Retry deployment.

### "Redis connection failed"
→ Check Redis is running: `docker compose logs redis`

### "Celery worker crashed"
→ Check worker logs: `docker compose logs celery-worker`

### "AWS credentials invalid"
→ Verify AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in .env  
→ Test credentials: `aws sts get-caller-identity`

### "Terraform plan timed out"
→ Complex architectures may take > 5 minutes for first plan  
→ Check backend logs: `docker compose logs backend`

---

## License

This minor project is for educational purposes.

---

## Related Documentation

- [Phase 1 & 2 Features](./PHASE_1_FOUNDATION_AND_VISUAL_DESIGNER.md)
- [API Reference](http://localhost:8000/docs) (when running)
- [Terraform Documentation](https://www.terraform.io/docs)
- [Checkov Documentation](https://www.checkov.io/)
- [Celery Documentation](https://docs.celeryproject.io/)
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
