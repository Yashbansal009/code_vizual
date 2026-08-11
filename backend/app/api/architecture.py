from fastapi import APIRouter, HTTPException, Depends
from sqlalchemy.orm import Session
from typing import List

from app.database.session import get_db
from app.schemas.architecture import (
    ArchitectureCreateRequest,
    ArchitectureUpdateRequest,
    ArchitectureResponse,
    ArchitectureSchema,
)
from app.services.architecture_service import ArchitectureService
from app.services.project_service import ProjectService

router = APIRouter(tags=["architectures"])


@router.get("/health")
def health() -> dict:
    return {"status": "ok"}


# --- Project-scoped architecture routes ---

@router.post("/projects/{project_id}/architectures", response_model=ArchitectureResponse, status_code=201)
def create_architecture(
    project_id: int,
    payload: ArchitectureCreateRequest,
    db: Session = Depends(get_db),
):
    project = ProjectService.get(db, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    result = ArchitectureService.create(db, project_id, payload)
    if not result["ok"]:
        raise HTTPException(status_code=400, detail=result["errors"])
    return result["record"]


@router.get("/projects/{project_id}/architectures", response_model=List[ArchitectureResponse])
def list_architectures_for_project(project_id: int, db: Session = Depends(get_db)):
    project = ProjectService.get(db, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return ArchitectureService.list_for_project(db, project_id)


# --- Global architecture routes ---

@router.get("/architectures", response_model=List[ArchitectureResponse])
def list_all_architectures(db: Session = Depends(get_db)):
    return ArchitectureService.list_all(db)


@router.get("/architectures/{architecture_id}", response_model=ArchitectureResponse)
def get_architecture(architecture_id: int, db: Session = Depends(get_db)):
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    return record


@router.put("/architectures/{architecture_id}", response_model=ArchitectureResponse)
def update_architecture(
    architecture_id: int,
    payload: ArchitectureUpdateRequest,
    db: Session = Depends(get_db),
):
    record = ArchitectureService.update(db, architecture_id, payload)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found or invalid update")
    return record


@router.delete("/architectures/{architecture_id}", status_code=204)
def delete_architecture(architecture_id: int, db: Session = Depends(get_db)):
    deleted = ArchitectureService.delete(db, architecture_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Architecture not found")


@router.get("/architectures/{architecture_id}/export")
def export_architecture(architecture_id: int, db: Session = Depends(get_db)):
    result = ArchitectureService.export(db, architecture_id)
    if not result:
        raise HTTPException(status_code=404, detail="Architecture not found")
    return result


@router.post("/architectures/{architecture_id}/validate")
def validate_architecture(architecture_id: int, db: Session = Depends(get_db)):
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)
    return ArchitectureService.validate(architecture)
