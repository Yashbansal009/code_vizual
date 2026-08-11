from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.architecture import router as architecture_router

app = FastAPI(title="Cloud Infrastructure Designer API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(architecture_router, prefix="/api")
