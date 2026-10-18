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


# ============================================================
# PHASE 2 ENDPOINTS
# ============================================================

# --- Validation ---

@router.post("/architectures/validate")
def validate_architecture_direct(payload: ArchitectureSchema):
    """Run deterministic validation rules directly on provided architecture schema without creating or modifying a database record."""
    from app.validation import engine as val_engine
    return val_engine.validate(payload)


@router.post("/architectures/{architecture_id}/validate")
def validate_architecture(architecture_id: int, db: Session = Depends(get_db)):
    """Run deterministic validation rules. AI is NOT involved."""
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)
    from app.validation import engine as val_engine
    return val_engine.validate(architecture)


@router.get("/architectures/{architecture_id}/validation")
def get_validation(architecture_id: int, db: Session = Depends(get_db)):
    """Run deterministic validation and return results (same as POST for simplicity)."""
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)
    from app.validation import engine as val_engine
    return val_engine.validate(architecture)


# --- Cost Estimation ---

@router.post("/architectures/cost")
def estimate_cost_direct(payload: ArchitectureSchema):
    """Deterministic cost estimate for provided architecture schema without requiring a saved record."""
    from app.cost import engine as cost_engine
    return cost_engine.estimate(payload)


@router.get("/architectures/{architecture_id}/cost")
def estimate_cost(architecture_id: int, db: Session = Depends(get_db)):
    """Deterministic cost estimate. AI is NOT involved."""
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)
    from app.cost import engine as cost_engine
    return cost_engine.estimate(architecture)


# --- Terraform Generation ---

@router.post("/architectures/{architecture_id}/terraform/generate")
def generate_terraform(architecture_id: int, db: Session = Depends(get_db)):
    """Generate Terraform deterministically. AI is NOT involved."""
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)

    # Validation must pass (no ERRORs) before Terraform generation
    from app.validation import engine as val_engine
    val_result = val_engine.validate(architecture)
    if not val_result.can_generate_terraform:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "Architecture has validation errors. Fix errors before generating Terraform.",
                "error_count": val_result.error_count,
                "findings": [f.model_dump() for f in val_result.findings if f.severity.value == "error"],
            },
        )

    from app.terraform import generator as tf_gen
    result = tf_gen.generate(architecture, architecture_id=architecture_id)
    return result


@router.get("/architectures/{architecture_id}/terraform")
def get_terraform(architecture_id: int, db: Session = Depends(get_db)):
    """Generate and return Terraform (GET convenience endpoint)."""
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)
    from app.terraform import generator as tf_gen
    return tf_gen.generate(architecture, architecture_id=architecture_id)


@router.get("/architectures/{architecture_id}/terraform/download")
def download_architecture_terraform_zip(architecture_id: int, db: Session = Depends(get_db)):
    """Generate and download all Terraform files as a zip archive."""
    import io, zipfile
    from fastapi.responses import StreamingResponse

    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)
    from app.terraform import generator as tf_gen
    result = tf_gen.generate(architecture, architecture_id=architecture_id)
    files = result.files.model_dump()

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for filename, content in files.items():
            if content:
                tf_filename = filename.replace('_tf', '.tf') if filename.endswith('_tf') else filename
                zf.writestr(tf_filename, content)
        safe_title = record.name or f"Architecture-{architecture_id}"
        zf.writestr(
            "README.md",
            f"# Terraform Configuration for {safe_title}\n\nGenerated by Cloud Vizual.\n\n## Quick Start\n```bash\nterraform init\nterraform plan\nterraform apply\n```\n",
        )
    buf.seek(0)
    safe_name = (record.name or f"architecture-{architecture_id}").lower().replace(' ', '-')
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}-terraform.zip"'},
    )


# --- AI Endpoints (Ollama — optional) ---

@router.get("/ai/status")
def ai_status():
    """Check Ollama availability and selected model. Non-AI features unaffected if unavailable."""
    from app.ai.service import AIService
    return AIService.status()


@router.post("/architectures/{architecture_id}/ai/analyze")
def ai_analyze(architecture_id: int, db: Session = Depends(get_db)):
    """AI analysis of architecture (security, reliability, etc.). Requires Ollama."""
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)

    from app.validation import engine as val_engine
    from app.ai.service import AIService
    from app.ai.exceptions import AIUnavailableError, AIModelNotFoundError, AIOutputParseError

    val_result = val_engine.validate(architecture)
    try:
        return AIService.analyze(architecture, val_result)
    except AIUnavailableError as e:
        raise HTTPException(status_code=503, detail={"message": str(e), "ai_unavailable": True})
    except AIModelNotFoundError as e:
        raise HTTPException(status_code=503, detail={"message": str(e), "ai_unavailable": True})
    except AIOutputParseError as e:
        raise HTTPException(status_code=502, detail={"message": str(e), "ai_parse_error": True})


@router.post("/architectures/{architecture_id}/ai/recommendations")
def ai_recommendations(architecture_id: int, db: Session = Depends(get_db)):
    """AI recommendations combining validation findings with AI insight. Requires Ollama."""
    record = ArchitectureService.get(db, architecture_id)
    if not record:
        raise HTTPException(status_code=404, detail="Architecture not found")
    architecture = ArchitectureSchema.model_validate(record.architecture_json)

    from app.validation import engine as val_engine
    from app.ai.service import AIService
    from app.ai.exceptions import AIUnavailableError, AIModelNotFoundError, AIOutputParseError

    val_result = val_engine.validate(architecture)
    try:
        return AIService.recommend(architecture, val_result)
    except AIUnavailableError as e:
        raise HTTPException(status_code=503, detail={"message": str(e), "ai_unavailable": True})
    except AIModelNotFoundError as e:
        raise HTTPException(status_code=503, detail={"message": str(e), "ai_unavailable": True})
    except AIOutputParseError as e:
        raise HTTPException(status_code=502, detail={"message": str(e), "ai_parse_error": True})


class AIGenerateRequest:
    pass


from pydantic import BaseModel as _BaseModel


class AIGenerateRequest(_BaseModel):
    prompt: str
    provider: str = "aws"
    region: str = "ap-south-1"


@router.post("/ai/generate")
def ai_generate(payload: AIGenerateRequest):
    """Generate architecture from natural language. Returns PROPOSAL only — user must accept.
    AI does NOT directly modify the database or any saved architecture.
    """
    from app.ai.service import AIService
    from app.ai.exceptions import AIUnavailableError, AIModelNotFoundError, AIOutputParseError

    try:
        return AIService.generate_architecture(
            prompt=payload.prompt,
            provider=payload.provider,
            region=payload.region,
        )
    except AIUnavailableError as e:
        raise HTTPException(status_code=503, detail={"message": str(e), "ai_unavailable": True})
    except AIModelNotFoundError as e:
        raise HTTPException(status_code=503, detail={"message": str(e), "ai_unavailable": True})
    except AIOutputParseError as e:
        raise HTTPException(status_code=502, detail={"message": str(e), "ai_parse_error": True})
