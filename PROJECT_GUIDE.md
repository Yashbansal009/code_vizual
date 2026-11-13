# CloudVisual (`code_vizual`) — Project & Architecture Guide

CloudVisual is an end-to-end **Visual Cloud Architecture Designer, IaC (Infrastructure as Code) Generator, AI Architect, and Cloud Deployment Platform**.

Instead of manually writing hundreds of lines of Terraform code or drawing static diagrams in tools like Draw.io or Lucidchart, CloudVisual allows users to:
1. **Design visually**: Drag and drop AWS cloud components on an interactive canvas.
2. **Generate with AI**: Type prompts like *"Create a resilient 3-tier web app with ALB, EC2, and RDS"* to automatically synthesize the diagram.
3. **Audit & Cost-Estimate**: Get real-time security benchmark warnings and monthly AWS cost calculations.
4. **Deploy to AWS**: Execute `terraform init`, `plan`, and `apply` asynchronously via Celery workers with 1-click provisioning and tear-down.

---

## 1. High-Level Architecture Overview

```mermaid
flowchart TD
    subgraph Frontend ["Frontend (React 18 + TypeScript + Vite)"]
        Canvas["Interactive Canvas\n(Nodes & Connections)"]
        Palette["Resource Palette\n(AWS Components)"]
        Props["Properties Panel\n(Config, OS, Git Repo)"]
        AIUI["AI Assistant UI\n(Prompt + Preview Graph)"]
        Cost["Cost Calculator Widget"]
        Audit["Security & Analysis Panel"]
        DeployUI["Deployment Modal\n(Live Logs & Status)"]
    end

    subgraph Backend ["Backend (FastAPI + Python 3.12)"]
        API["REST API Router\n(/architectures, /deploy, /ai)"]
        AIEngine["AI Service & Ollama Provider\n(Local LLM + Heuristics)"]
        ValEngine["Validation Engine\n(Security & CIS Rules)"]
        CostEngine["Cost Estimation Engine\n(AWS Pricing Matrix)"]
        TFGen["Terraform Generator\n(Graph to HCL .tf)"]
        TFExec["Terraform Executor\n(init, plan, apply, destroy)"]
    end

    subgraph Workers ["Async Task Queue"]
        Redis[("Redis Message Broker")]
        CeleryWorker["Celery Background Worker"]
    end

    subgraph External ["External Services & Targets"]
        Ollama["Local Ollama LLM\n(Llama 3, Mistral, Qwen)"]
        AWS["AWS Cloud\n(EC2, RDS, VPC, S3)"]
        Postgres[("PostgreSQL / Supabase")]
    end

    Canvas --> Palette
    Canvas --> Props
    Canvas --> AIUI
    AIUI -->|Generate request| API
    Canvas -->|Sync / Deploy| API
    API --> AIEngine
    AIEngine --> Ollama
    API --> ValEngine
    API --> CostEngine
    API --> TFGen
    API --> Redis
    Redis --> CeleryWorker
    CeleryWorker --> TFExec
    TFExec --> AWS
    API --> Postgres
```

---

## 2. Frontend Components (`frontend/src/`)

### Canvas & UI Components (`components/`)

| Component | File | Role & Purpose |
|---|---|---|
| **Canvas** | `Canvas.tsx` | The core interactive workspace. Renders nodes (EC2, RDS, S3, VPC), renders directional connection lines, handles multi-touch panning/zooming, node selection, drag-and-drop, and grid snapping. |
| **Resource Palette** | `ResourcePalette.tsx` | The left sidebar containing categorized AWS cloud building blocks (Compute, Database, Storage, Networking, Security) ready to be dragged onto the canvas. |
| **Properties Panel** | `PropertiesPanel.tsx` | The inspector sidebar. When an EC2 or RDS node is selected, this panel configures instance types (`t3.micro`), Operating Systems (Ubuntu, Debian, RHEL, Windows, macOS), open ports, storage sizes, and Git repository URLs for automated deployment. |
| **AI Assistant** | `AIAssistant.tsx` | The AI prompt modal. Connects to the local Ollama LLM or heuristic parser. Features **Accept / Reject** preview diffing, pre-canned architecture templates, model detection badges, and architectural improvement recommendations. |
| **Analysis Panel** | `AnalysisPanel.tsx` | Live architectural security auditor. Detects misconfigurations like unencrypted S3 buckets, open `0.0.0.0/0` SSH access, or databases placed outside private subnets. |
| **Cost Widget** | `CostWidget.tsx` | Floating widget displaying an updated monthly dollar estimate based on the active nodes in the canvas (EC2 hourly rate, EBS volumes, RDS tiers). |
| **Code Panel** | `CodePanel.tsx` | Real-time Terraform code viewer. Renders generated `.tf` code with syntax highlighting, copy-to-clipboard, and single-click `.zip` export. |
| **Deploy Modal** | `DeployModal.tsx` | Cloud deployment control room. Accepts AWS credentials/region, triggers the background Celery deployment task, streams live Terraform terminal logs, displays public IP/DNS when complete, and includes a **Destroy Infrastructure** flow. |
| **Minimap & WorkspaceTabs** | `Minimap.tsx`, `WorkspaceTabs.tsx` | Supports working on multiple architectures simultaneously with tab switching and bird's-eye canvas navigation. |

---

## 3. What `.ts` and `.tsx` Files Are

### Difference between `.ts` and `.tsx`
* **`.tsx` (TypeScript XML)**: Used for **React UI components** that render HTML/JSX elements (e.g. `App.tsx`, `Canvas.tsx`, `AIAssistant.tsx`).
* **`.ts` (Pure TypeScript)**: Used for **pure business logic, data models, utilities, algorithms, and API clients** with no HTML or JSX tags.

### Project `.ts` Files Breakdown

#### Core Types & State
| File | What It Does |
|---|---|
| `frontend/src/types.ts` | Master TypeScript interface definitions across the app: `ResourceNode`, `Connection`, `Architecture`, `DeploymentStatus`, resource configurations. |
| `frontend/src/hooks/useWorkspace.ts` | Custom React hook managing multi-architecture tabs, active tab switching, undo/redo state, and persistence. |

#### Architecture Logic & Engines (`frontend/src/lib/`)
| File | What It Does |
|---|---|
| `terraform.ts` | **Terraform Generator**: Converts the canvas graph (nodes + connections) into valid HashiCorp HCL (`main.tf`, `variables.tf`, `outputs.tf`). |
| `analysis.ts` | **Security & Cost Engine**: Checks security compliance rules and calculates live monthly pricing estimates. |
| `aiParser.ts` | **Local NLP Parser**: Fallback heuristic parser that interprets user text prompts into graph nodes and connections offline without external APIs. |
| `architectureService.ts` | **Backend API Client**: Sends HTTP requests to FastAPI for saving/loading architectures, checking Ollama status, and launching deployments. |
| `errorExplainer.ts` | **Error Parser**: Translates raw Terraform errors into actionable, user-friendly solutions. |
| `timeEstimator.ts` | Estimates deployment duration based on selected AWS resources (e.g. RDS ~5-10m, EC2 ~1-2m). |
| `zip.ts` | Packages the generated `.tf` files and `README` into a downloadable `.zip` archive using JSZip. |
| `supabase.ts` | Cloud database client initialized with graceful fallback to browser `localStorage`. |

#### Catalogs & Presets (`frontend/src/data/`)
| File | What It Does |
|---|---|
| `resourceCatalog.ts` | Catalog of AWS resources (EC2, S3, RDS, Lambda, VPC, ALB, DynamoDB) with default ports, icons, and configuration metadata. |
| `templates.ts` | Pre-built architecture templates (*3-Tier Web App*, *Serverless API*, *Static Website Hosting*). |
| `regions.ts` | AWS regions directory (e.g., `ap-south-1`, `us-east-1`, `eu-central-1`). |

---

## 4. Backend Components (`backend/app/`)

### API Layer (`app/api/`)
- `architecture.py`: REST CRUD operations for architectures (save, load, list, delete).
- `deployments.py`: Endpoints to trigger deployments, stream execution logs, check deployment status, and tear down infrastructure.
- `projects.py`: Grouping and organizational structure for cloud architectures.

### AI Engine (`app/ai/`)
- `ollama_provider.py`: Connects to local Ollama (`http://localhost:11434` or Docker `host.docker.internal:11434`). Auto-discovers installed models (`llama3:8b`, `mistral`, `qwen2.5`, etc.) with zero-data-leakage.
- `service.py`: Enforces strict JSON schemas for model output and coordinates fallback handling.

### Validation & Security Engine (`app/validation/`)
- `engine.py`: Runs architecture graphs through automated security benchmark rules.
- **Rules (`rules/`)**:
  - `open_security_group.py`: Flags ports 22 or 3389 exposed to `0.0.0.0/0`.
  - `public_bucket.py`: Flags S3 buckets lacking public access block.
  - `public_database.py`: Flags databases placed in public subnets.
  - `missing_backup.py`: Flags databases without automated snapshot retention.

### Cost Engine (`app/cost/`)
- `engine.py` & `pricing.py`: Computes predictable monthly budgets for AWS resources based on instance sizing, storage gigabytes, and provisioned IOPS.

### Terraform & Execution Layer (`app/terraform/` & `app/tasks.py`)
- `generator.py` & `aws_resources.py`: Generates complete Terraform configurations, including auto-generating VPCs, subnets, route tables, and security groups if omitted.
- `execution.py`: Subprocess execution wrapper managing isolated directories (`/tmp/terraform/<deployment_id>`), running `terraform init`, `plan`, `apply`, and `destroy`.

---

## 5. What Celery Worker and Redis Do

### Why are they needed?
Deploying cloud infrastructure to AWS takes **3 to 10+ minutes**. If FastAPI ran this inside an HTTP request, your browser would **freeze and timeout with HTTP 504 Gateway Timeout**.

### 1. Redis (The Message Queue / Postbox)
- Acts as the **queue and messenger**.
- When you click **Deploy**, FastAPI immediately enqueues a job ticket into Redis:
  > *"Deploy Architecture #12 to AWS!"*
- FastAPI responds to your browser in **milliseconds** so the UI never freezes.

### 2. Celery Worker (The Background Worker)
- An asynchronous background worker reading tickets from Redis.
- Performs all long-running tasks:
  1. Sets up the temporary deployment directory.
  2. Runs `terraform init`, `terraform plan`, and `terraform apply`.
  3. Provisions real AWS resources.
  4. Streams execution logs and progress back to the database.

> **Summary:**  
> **Redis** is the **To-Do List (Queue)** holding deployment requests.  
> **Celery** is the **Background Worker** reading that list and executing Terraform on AWS.

---

## 6. End-to-End User Workflow

```
1. Visual Design: User drags VPC -> Subnet -> EC2 -> RDS onto Canvas
                    ↓
2. Verification: Analysis panel checks security rules; Cost widget updates live price
                    ↓
3. Code Generation: CodePanel synthesizes Terraform HCL (.tf) with 1-click ZIP export
                    ↓
4. Live Cloud Deploy: DeployModal submits task to Celery -> Terraform runs -> AWS resources created
                    ↓
5. Clean Up: 1-click "Destroy Infrastructure" deletes all AWS resources to prevent cloud bills
```

