from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database.session import engine, Base
from app.api.architecture import router as architecture_router
from app.api.projects import router as projects_router
from app.api.providers import router as providers_router
from app.api.deployments import router as deployments_router

# Import models so Base knows about them before create_all
import app.models.project  # noqa: F401
import app.models.architecture  # noqa: F401
import app.models.deployment  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Create all tables on startup and ensure default project exists."""
    Base.metadata.create_all(bind=engine)
    # Seed default project (id=1) if projects table is empty
    from app.database.session import SessionLocal
    from app.models.project import Project
    db = SessionLocal()
    try:
        if not db.query(Project).filter(Project.id == 1).first():
            default_project = Project(id=1, name="Default Project", description="Default workspace project")
            db.add(default_project)
            db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()
    yield


app = FastAPI(
    title="Cloud Infrastructure Designer API",
    description="Phase 2 — Visual Designer + Validation + Cost Estimation + Terraform + Local AI",
    version="2.0.0",
    lifespan=lifespan,
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "message": "Cloud Infrastructure Designer API",
        "docs": "/docs",
        "health": "/api/health",
    }


@app.get("/health")
def health():
    return {"status": "ok"}


app.include_router(architecture_router, prefix="/api")
app.include_router(projects_router, prefix="/api")
app.include_router(providers_router, prefix="/api")
app.include_router(deployments_router, prefix="/api")

