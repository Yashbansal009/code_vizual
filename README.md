<<<<<<< HEAD
# AI-Assisted Visual Cloud Infrastructure Designer

## Phase 1 starter

This workspace contains a simple Phase 1 implementation with:

- a FastAPI backend for architecture CRUD and validation
- a Vite + React + TypeScript frontend designer UI
- a provider-aware architecture model for AWS
- save/load support using an in-memory store

## Run locally

### Backend

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Then open http://localhost:5173.

## Manual data to fill

You will need to provide:

- project name
- provider selection (AWS is preconfigured)
- region selection (ap-south-1, us-east-1, eu-west-1)
- architecture resources and connections in the designer
- optional saved project names

## Next steps for later phases

- replace the in-memory database with PostgreSQL + SQLAlchemy
- add real Terraform export
- add validation rules and cost estimation
- integrate with a local AI backend
=======
# AI-Assisted Visual Cloud Infrastructure Designer

## Phase 1 starter

This workspace contains a simple Phase 1 implementation with:

- a FastAPI backend for architecture CRUD and validation
- a Vite + React + TypeScript frontend designer UI
- a provider-aware architecture model for AWS
- save/load support using an in-memory store

## Run locally

### Backend

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Then open http://localhost:5173.

## Manual data to fill

You will need to provide:

- project name
- provider selection (AWS is preconfigured)
- region selection (ap-south-1, us-east-1, eu-west-1)
- architecture resources and connections in the designer
- optional saved project names

## Next steps for later phases

- replace the in-memory database with PostgreSQL + SQLAlchemy
- add real Terraform export
- add validation rules and cost estimation
- integrate with a local AI backend
>>>>>>> d29806f (Initial Phase 1 scaffold)
