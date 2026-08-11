# AI-Assisted Visual Cloud Infrastructure Designer & Terraform Generator

# PHASE 1 — Foundation, Provider-Agnostic Architecture Designer & Backend Core

## 1. Project Context

We are developing a 4th-year BTech CSE minor project called:

**AI-Assisted Visual Cloud Infrastructure Designer & Terraform Generator**

The minor project is an independently runnable cloud infrastructure design and Infrastructure-as-Code platform.

The system allows users to:

1. Visually design cloud infrastructure.
2. Represent the architecture using a provider-aware but internally standardized JSON model.
3. Validate the architecture.
4. Later analyze the architecture using a locally hosted AI.
5. Estimate infrastructure cost.
6. Generate Terraform.
7. Validate Terraform.
8. Optionally deploy the generated infrastructure directly.

The minor project must be able to run independently.

It must NOT require the user's separate live project to be running.

---

# 2. Relationship With Future Live Project

A separate future project will be developed as a:

**Multi-Cloud DevOps Deployment Orchestration Platform**

The future live project will manage:

* application instances
* cloud provider selection
* region selection
* cloud services
* AWS deployment
* Azure deployment
* GCP deployment
* Kubernetes
* CI/CD
* security scanning
* monitoring
* logging
* cost management

The two projects may later communicate through:

```text
REST APIs / Events
```

However, this integration is OPTIONAL.

Both projects must remain independently runnable.

---

# 3. Integration Architecture

The intended long-term architecture is:

```text
                ┌─────────────────────────────┐
                │       MINOR PROJECT         │
                │                             │
                │ Visual Cloud Architecture   │
                │        Designer              │
                │            ↓                │
                │ Architecture JSON           │
                │            ↓                │
                │ Validation Engine            │
                │            ↓                │
                │ Terraform Generator          │
                │            ↓                │
                │ Cost Estimator               │
                └─────────────┬───────────────┘
                              │
                     REST API / Events
                              │
                              ▼
          ┌───────────────────────────────────────┐
          │            LIVE PROJECT                │
          │                                       │
          │        DevOps Orchestration            │
          │               ↓                       │
          │       ┌───────┴────────┐              │
          │       ↓                ↓              │
          │   AWS Deployment   Azure/GCP          │
          │                       ↓               │
          │                  Kubernetes           │
          │                       ↓               │
          │                     CI/CD              │
          │                       ↓               │
          │              Security Scanning        │
          │                       ↓               │
          │              Monitoring/Logging       │
          │                       ↓               │
          │                Cost Management        │
          └───────────────────────────────────────┘
```

The minor project must NOT assume that the live project exists.

---

# 4. Core Architectural Principle

The architecture representation must be designed to be reusable by future cloud providers.

Do NOT make the entire internal architecture dependent on AWS-specific React Flow logic.

Use a provider-aware architecture model.

Example:

```json
{
  "provider": "aws",
  "region": "ap-south-1",
  "resources": [
    {
      "id": "compute-1",
      "type": "compute",
      "provider_type": "aws_instance",
      "name": "web_server"
    }
  ]
}
```

The important distinction is:

```text
type
    ↓
Provider-neutral conceptual resource

provider_type
    ↓
Cloud-specific implementation
```

For example:

```text
compute
    ↓
AWS → aws_instance
Azure → azurerm_linux_virtual_machine
GCP → google_compute_instance
```

Phase 1 only implements AWS.

The architecture model must nevertheless allow future providers.

---

# 5. Phase 1 Objective

Build the complete foundation of the minor project.

At the end of Phase 1, the user must be able to:

* Start the application locally.
* Create a project.
* Open an architecture designer.
* Drag cloud resources onto a canvas.
* Move resources.
* Connect resources.
* Edit resource properties.
* Delete resources.
* Save the architecture.
* Load the architecture later.
* Store architecture data in PostgreSQL.
* Retrieve architecture through REST APIs.
* Export architecture JSON.
* Select the cloud provider.
* Select a region.
* Maintain a provider-neutral architecture representation.

The Phase 1 application must be independently runnable.

No live project is required.

No AWS deployment is required.

No AI service is required.

---

# 6. Technology Stack

## Frontend

* React
* TypeScript
* Vite
* React Flow
* Tailwind CSS
* Zustand
* TanStack Query

## Backend

* Python
* FastAPI
* Pydantic
* SQLAlchemy
* Alembic

## Database

* PostgreSQL

## Development

* Docker
* Docker Compose
* Git

---

# 7. Repository Structure

Use:

```text
cloud-infrastructure-designer/
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── features/
│   │   ├── pages/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── store/
│   │   ├── types/
│   │   └── utils/
│   ├── package.json
│   └── vite.config.ts
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── database/
│   │   ├── providers/
│   │   ├── architecture/
│   │   ├── core/
│   │   └── main.py
│   │
│   ├── tests/
│   ├── requirements.txt
│   └── alembic.ini
│
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

---

# 8. Provider Architecture

Create a provider abstraction.

Conceptually:

```text
Provider
   │
   ├── AWS
   ├── Azure
   └── GCP
```

Only AWS needs to be implemented in Phase 1.

The architecture should not require rewriting the frontend when Azure or GCP is eventually introduced.

Create provider configuration such as:

```text
provider
provider_region
available_resource_types
```

---

# 9. Initial AWS Resources

Support:

```text
VPC
Subnet
EC2
Security Group
Application Load Balancer
RDS
S3
IAM Role
Auto Scaling Group
CloudWatch
```

Internally represent them using standardized resource categories where practical.

Example:

```text
compute
network
database
storage
load_balancer
security
identity
monitoring
scaling
```

---

# 10. Architecture JSON

Architecture JSON is the most important integration contract.

Example:

```json
{
  "version": "1.0",
  "provider": "aws",
  "region": "ap-south-1",
  "resources": [
    {
      "id": "vpc-1",
      "type": "network",
      "provider_type": "aws_vpc",
      "name": "main_vpc",
      "properties": {},
      "position": {
        "x": 100,
        "y": 100
      }
    },
    {
      "id": "ec2-1",
      "type": "compute",
      "provider_type": "aws_instance",
      "name": "web_server",
      "properties": {
        "instance_type": "t3.micro"
      },
      "position": {
        "x": 400,
        "y": 200
      }
    }
  ],
  "connections": [
    {
      "id": "connection-1",
      "from": "vpc-1",
      "to": "ec2-1",
      "relationship": "contains"
    }
  ]
}
```

Required fields:

```text
version
provider
region
resources
connections
```

Every resource requires:

```text
id
type
provider_type
name
properties
position
```

---

# 11. Why provider-neutral architecture is required

The future live project may send infrastructure requirements to this project.

Example:

```json
{
  "provider": "aws",
  "region": "ap-south-1",
  "resources": []
}
```

The minor project must be able to accept this architecture through an API in the future.

Similarly, the minor project must be able to export its architecture for consumption by the live project.

Do not tightly couple this integration to the UI.

---

# 12. Visual Architecture Designer

Use React Flow.

Support:

* Add resource
* Move resource
* Select resource
* Edit resource
* Delete resource
* Connect resources
* Delete connections
* Save
* Load

Create reusable resource node components.

---

# 13. Resource Registry

Do not hardcode resource logic throughout the application.

Create a registry:

```typescript
type ResourceDefinition = {
    type: string;
    providerType: string;
    displayName: string;
    category: string;
    defaultProperties: Record<string, unknown>;
};
```

This allows future providers to register their own resources.

---

# 14. Provider Selection

The designer must expose:

```text
Cloud Provider:
[ AWS ▼ ]

Region:
[ ap-south-1 ▼ ]
```

Only AWS regions are required in Phase 1.

The UI should be structured so future providers can supply their own regions.

---

# 15. Backend API

Projects:

```http
POST /api/projects
GET /api/projects
GET /api/projects/{project_id}
DELETE /api/projects/{project_id}
```

Architectures:

```http
POST /api/projects/{project_id}/architectures
GET /api/projects/{project_id}/architectures
GET /api/architectures/{architecture_id}
PUT /api/architectures/{architecture_id}
DELETE /api/architectures/{architecture_id}
```

Provider information:

```http
GET /api/providers
GET /api/providers/{provider}/regions
GET /api/providers/{provider}/resources
```

---

# 16. Future Integration API Boundary

Create an initial API design for external consumers.

Do not make the live project a dependency.

Provide an export endpoint:

```http
GET /api/architectures/{architecture_id}/export
```

Return standardized architecture JSON.

Design a future import endpoint:

```http
POST /api/integrations/architectures/import
```

This endpoint may initially be disabled or implemented minimally.

The important requirement is that the architecture JSON is a documented integration contract.

---

# 17. Database

Use PostgreSQL.

Projects:

```text
id
name
description
created_at
updated_at
```

Architectures:

```text
id
project_id
name
provider
region
architecture_json
created_at
updated_at
```

Use JSONB for architecture_json.

Do not unnecessarily normalize every cloud resource into separate database tables.

---

# 18. Pydantic

Validate all architecture input.

Never trust frontend JSON.

Validate:

* provider
* region
* resource IDs
* resource types
* provider types
* connections
* required properties
* architecture version

---

# 19. Docker

Docker Compose must start:

```text
frontend
backend
postgres
```

The application must be runnable using:

```bash
docker compose up
```

---

# 20. Testing

Backend:

* pytest
* FastAPI TestClient

Frontend:

* Vitest
* React Testing Library

Test:

* project CRUD
* architecture CRUD
* architecture validation
* resource creation
* connection creation
* provider selection
* region selection
* JSON export
* invalid architecture rejection

---

# 21. Phase 1 Acceptance Criteria

All must pass:

* [ ] Frontend starts
* [ ] Backend starts
* [ ] PostgreSQL starts
* [ ] Alembic migration works
* [ ] Project CRUD works
* [ ] Architecture CRUD works
* [ ] React Flow designer works
* [ ] AWS resources can be added
* [ ] Resources can be connected
* [ ] Resource properties can be edited
* [ ] Architecture can be saved
* [ ] Architecture can be loaded
* [ ] Architecture JSON is persisted
* [ ] Provider and region are stored
* [ ] Architecture export works
* [ ] Invalid architectures are rejected
* [ ] Backend tests pass
* [ ] Frontend tests pass

# PHASE 1 END CONDITION

The Phase 1 application must be independently runnable and testable.

It must work without:

* the future live project
* Ollama
* paid AI APIs
* AWS credentials

The resulting architecture JSON must be a stable integration contract for Phase 2 and the future live project.
