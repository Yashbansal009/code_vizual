from fastapi import APIRouter, HTTPException
from app.schemas.architecture import ArchitectureCreateRequest, ArchitectureSchema
from app.services.architecture_service import ArchitectureService

router = APIRouter()


@router.get("/health")
def health() -> dict:
    return {"status": "ok"}


@router.post("/architectures")
def create_architecture(payload: ArchitectureCreateRequest) -> dict:
    result = ArchitectureService.create_architecture(payload.name, payload.architecture)
    if not result["ok"]:
        raise HTTPException(status_code=400, detail=result["errors"])
    return result


@router.get("/architectures")
def list_architectures() -> list[dict]:
    return ArchitectureService.list_architectures()


@router.get("/architectures/{record_id}")
def get_architecture(record_id: int) -> dict:
    result = ArchitectureService.get_architecture(record_id)
    if not result["ok"]:
        raise HTTPException(status_code=404, detail=result["message"])
    return result


@router.post("/architectures/{record_id}/validate")
def validate_architecture(record_id: int) -> dict:
    result = ArchitectureService.get_architecture(record_id)
    if not result["ok"]:
        raise HTTPException(status_code=404, detail=result["message"])
    architecture = ArchitectureSchema.model_validate(result["record"]["architecture_json"])
    return ArchitectureService.validate_architecture(architecture)
