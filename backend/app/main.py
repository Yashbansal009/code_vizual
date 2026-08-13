from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database.session import engine, Base
from app.api.architecture import router as architecture_router
from app.api.projects import router as projects_router
from app.api.providers import router as providers_router

# Import models so Base knows about them before create_all
import app.models.project  # noqa: F401
import app.models.architecture  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Create all tables on startup (fallback; Alembic is preferred in production)."""
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="Cloud Infrastructure Designer API",
    description="Phase 1 — Visual Cloud Architecture Designer",
    version="1.0.0",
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

