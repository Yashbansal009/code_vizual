"""Phase 3 Deployment API routes."""
from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks, Header
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from datetime import datetime, timedelta, timezone

from app.database.session import get_db
from app.services.deployment_service import (
    DeploymentService,
    DeploymentCreateRequest,
    DeploymentResponse,
)
from app.models.architecture import Architecture
from app.models.deployment import Deployment, TerraformGeneration, DeploymentMode, DeploymentStatus
from app.schemas.architecture import ArchitectureSchema
from app.terraform.generator import generate as generate_terraform
from app.terraform.checkov_scanner import CheckovScanner
from app.terraform.execution import TerraformExecutor
from app.tasks import run_terraform_plan, run_checkov_scan, run_terraform_apply, validate_terraform
from pydantic import BaseModel
import os
from typing import Dict, Any

router = APIRouter(tags=["deployments"])


class DeploymentApprovalRequest(BaseModel):
    """Request to approve a deployment."""
    reason: Optional[str] = None
    security_override: bool = False
    override_reason: Optional[str] = None


class DeploymentRejectionRequest(BaseModel):
    """Request to reject a deployment."""
    reason: Optional[str] = None


# ============================================================
# Deployment CRUD
# ============================================================

@router.post("/architectures/{architecture_id}/deployments", response_model=DeploymentResponse, status_code=201)
def create_deployment(
    architecture_id: int,
    payload: DeploymentCreateRequest,
    db: Session = Depends(get_db),
):
    """Create a new deployment.
    
    Modes:
    - generate_only: Generate Terraform only
    - deploy: Generate Terraform + prepare for deployment
    """
    # Lock this architecture row while creating a live deployment. This makes
    # concurrent clicks/requests serialize so the second request can see the
    # first deployment record before it creates another one.
    arch = db.query(Architecture).filter(Architecture.id == architecture_id).with_for_update().first()
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    if payload.mode == DeploymentMode.DEPLOY:
        active_statuses = [
            DeploymentStatus.RUNNING,
            DeploymentStatus.SECURITY_SCAN,
            DeploymentStatus.PLAN_READY,
            DeploymentStatus.AWAITING_APPROVAL,
            DeploymentStatus.APPLYING,
        ]
        recent_queue_cutoff = datetime.now(timezone.utc) - timedelta(minutes=15)
        active_deployment = (
            db.query(Deployment)
            .filter(
                Deployment.architecture_id == architecture_id,
                Deployment.mode == DeploymentMode.DEPLOY,
                or_(
                    Deployment.status.in_(active_statuses),
                    and_(
                        Deployment.status == DeploymentStatus.QUEUED,
                        Deployment.updated_at >= recent_queue_cutoff,
                    ),
                ),
            )
            .order_by(Deployment.id.desc())
            .first()
        )
        if active_deployment:
            status = active_deployment.status.value if hasattr(active_deployment.status, "value") else str(active_deployment.status)
            raise HTTPException(
                status_code=409,
                detail=f"Deployment #{active_deployment.id} is already {status} for this architecture. Wait for it to finish before starting another deploy.",
            )
    
    result = DeploymentService.create(db, architecture_id, payload)
    if not result["ok"]:
        raise HTTPException(status_code=400, detail=result.get("errors", ["Unknown error"]))
    
    return result["record"]


@router.get("/deployments/{deployment_id}", response_model=DeploymentResponse)
def get_deployment(deployment_id: int, db: Session = Depends(get_db)):
    """Get deployment details."""
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")
    return deployment


@router.get("/deployments", response_model=List[DeploymentResponse])
def list_deployments(db: Session = Depends(get_db)):
    """List all deployments."""
    return DeploymentService.list_all(db)


@router.get("/architectures/{architecture_id}/deployments", response_model=List[DeploymentResponse])
def list_deployments_for_architecture(architecture_id: int, db: Session = Depends(get_db)):
    """List deployments for an architecture."""
    arch = db.query(Architecture).filter(Architecture.id == architecture_id).first()
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")
    return DeploymentService.list_for_architecture(db, architecture_id)


# ============================================================
# Terraform Generation & Validation
# ============================================================

@router.post("/deployments/{deployment_id}/generate-terraform")
def generate_terraform_for_deployment(deployment_id: int, db: Session = Depends(get_db)):
    """Generate Terraform for a deployment.
    
    This endpoint:
    1. Gets the architecture
    2. Generates Terraform
    3. Creates a TerraformGeneration record
    4. Associates it with the deployment
    """
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    # Get architecture
    arch = db.query(Architecture).filter(Architecture.id == deployment.architecture_id).first()
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    # Parse architecture
    try:
        architecture = ArchitectureSchema.model_validate(arch.architecture_json)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid architecture: {str(e)}")

    # Validate architecture before terraform generation
    from app.validation import engine as val_engine
    val_result = val_engine.validate(architecture)
    if not val_result.can_generate_terraform:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "Architecture has validation errors. Fix before generating Terraform.",
                "error_count": val_result.error_count,
                "findings": [f.model_dump() for f in val_result.findings if f.severity.value == "error"],
            }
        )

    # Generate Terraform
    try:
        terraform_result = generate_terraform(architecture, architecture_id=arch.id)
        if terraform_result.error:
            raise HTTPException(status_code=400, detail=terraform_result.error)

        # Convert TerraformFiles to dict for storage
        terraform_files = {
            "main.tf": terraform_result.files.main_tf,
            "variables.tf": terraform_result.files.variables_tf,
            "outputs.tf": terraform_result.files.outputs_tf,
            "providers.tf": terraform_result.files.providers_tf,
            "versions.tf": terraform_result.files.versions_tf,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Terraform generation error: {str(e)}")

    # Create TerraformGeneration record
    terraform_gen = TerraformGeneration(
        architecture_id=arch.id,
        terraform_files=terraform_files,
        fmt_valid=False,
        validate_valid=False,
    )
    db.add(terraform_gen)
    db.flush()

    # Associate with deployment
    DeploymentService.set_terraform_generation(db, deployment_id, terraform_gen.id)
    db.commit()

    # Trigger async validation task
    validate_terraform.delay(deployment_id, terraform_gen.id)

    return {
        "ok": True,
        "deployment_id": deployment_id,
        "terraform_generation_id": terraform_gen.id,
        "terraform_files": terraform_files,
        "message": "Terraform generated. Validation in progress.",
    }


@router.get("/terraform-generations/{terraform_generation_id}")
def get_terraform_generation(terraform_generation_id: int, db: Session = Depends(get_db)):
    """Get terraform generation details."""
    terraform_gen = db.query(TerraformGeneration).filter(
        TerraformGeneration.id == terraform_generation_id
    ).first()
    
    if not terraform_gen:
        raise HTTPException(status_code=404, detail="Terraform generation not found")
    
    return {
        "id": terraform_gen.id,
        "architecture_id": terraform_gen.architecture_id,
        "terraform_files": terraform_gen.terraform_files,
        "fmt_valid": terraform_gen.fmt_valid,
        "validate_valid": terraform_gen.validate_valid,
        "checkov_passed": terraform_gen.checkov_passed,
        "checkov_findings": terraform_gen.checkov_findings or [],
        "created_at": terraform_gen.created_at,
    }


@router.get("/deployments/{deployment_id}/download-terraform")
def download_terraform_zip(deployment_id: int, db: Session = Depends(get_db)):
    """Download all Terraform files as a zip archive."""
    import io, zipfile
    from fastapi.responses import StreamingResponse

    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    terraform_gen = db.query(TerraformGeneration).filter(
        TerraformGeneration.id == deployment.terraform_generation_id
    ).first()
    if not terraform_gen or not terraform_gen.terraform_files:
        raise HTTPException(status_code=404, detail="Terraform files not found. Generate them first.")

    # Build in-memory zip
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for filename, content in terraform_gen.terraform_files.items():
            zf.writestr(filename, content or "")
    buf.seek(0)

    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename=terraform-deployment-{deployment_id}.zip"},
    )


# ============================================================
# Security Scan
# ============================================================

@router.post("/deployments/{deployment_id}/security-scan")
def run_security_scan(deployment_id: int, db: Session = Depends(get_db)):
    """Run Checkov security scan on terraform.
    
    This is an async operation. Returns job ID to poll.
    """
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    if not deployment.terraform_generation_id:
        raise HTTPException(status_code=400, detail="No Terraform generated yet")

    # Trigger async scan
    task = run_checkov_scan.delay(deployment_id, deployment.terraform_generation_id)

    return {
        "ok": True,
        "deployment_id": deployment_id,
        "task_id": task.id,
        "message": "Security scan started",
    }


@router.get("/deployments/{deployment_id}/security-scan-results")
def get_security_scan_results(deployment_id: int, db: Session = Depends(get_db)):
    """Get security scan results for deployment."""
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    if not deployment.terraform_generation_id:
        raise HTTPException(status_code=400, detail="No Terraform generated yet")

    terraform_gen = db.query(TerraformGeneration).filter(
        TerraformGeneration.id == deployment.terraform_generation_id
    ).first()

    if not terraform_gen:
        raise HTTPException(status_code=404, detail="Terraform generation not found")

    return {
        "deployment_id": deployment_id,
        "checkov_passed": terraform_gen.checkov_passed,
        "findings": terraform_gen.checkov_findings or [],
    }


# ============================================================
# Terraform Plan
# ============================================================

@router.post("/deployments/{deployment_id}/plan")
def run_plan(
    deployment_id: int,
    db: Session = Depends(get_db),
    x_aws_access_key_id: Optional[str] = Header(None),
    x_aws_secret_access_key: Optional[str] = Header(None),
    x_aws_region: Optional[str] = Header(None),
    x_aws_session_token: Optional[str] = Header(None),
):
    """Run terraform plan.
    
    This is an async operation. Returns task ID to poll for results.
    
    Requires:
    - Terraform generation completed
    - Terraform validation passed
    """
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    if not deployment.terraform_generation_id:
        raise HTTPException(status_code=400, detail="No Terraform generated yet")

    terraform_gen = db.query(TerraformGeneration).filter(
        TerraformGeneration.id == deployment.terraform_generation_id
    ).first()

    if not terraform_gen:
        raise HTTPException(status_code=404, detail="Terraform generation not found")

    # Get AWS credentials (request headers first, then server environment fallback)
    aws_env = _get_aws_credentials(
        x_aws_access_key_id=x_aws_access_key_id,
        x_aws_secret_access_key=x_aws_secret_access_key,
        x_aws_region=x_aws_region,
        x_aws_session_token=x_aws_session_token,
    )

    # Trigger async plan
    task = run_terraform_plan.delay(deployment_id, aws_env=aws_env)

    return {
        "ok": True,
        "deployment_id": deployment_id,
        "task_id": task.id,
        "message": "Terraform plan started",
    }


@router.get("/deployments/{deployment_id}/plan")
def get_plan_results(deployment_id: int, db: Session = Depends(get_db)):
    """Get terraform plan results."""
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    return {
        "deployment_id": deployment_id,
        "status": deployment.status.value,
        "plan_summary": deployment.plan_summary,
        "error": deployment.error_message,
    }


# ============================================================
# Approval
# ============================================================

@router.post("/deployments/{deployment_id}/approve")
def approve_deployment(
    deployment_id: int,
    payload: DeploymentApprovalRequest,
    db: Session = Depends(get_db),
):
    """Explicitly approve a deployment.
    
    Must be called before terraform apply can run.
    """
    result = DeploymentService.approve(
        db,
        deployment_id,
        reason=payload.reason,
        security_override=payload.security_override,
        override_reason=payload.override_reason,
    )

    if not result["ok"]:
        raise HTTPException(status_code=400, detail=result.get("errors", ["Approval failed"]))

    return result["record"]


@router.post("/deployments/{deployment_id}/reject")
def reject_deployment(
    deployment_id: int,
    payload: DeploymentRejectionRequest,
    db: Session = Depends(get_db),
):
    """Reject a deployment."""
    result = DeploymentService.reject(db, deployment_id, reason=payload.reason)

    if not result["ok"]:
        raise HTTPException(status_code=400, detail=result.get("errors", ["Rejection failed"]))

    return result["record"]


# ============================================================
# Apply
# ============================================================

@router.post("/deployments/{deployment_id}/apply")
def apply_deployment(
    deployment_id: int,
    db: Session = Depends(get_db),
    x_aws_access_key_id: Optional[str] = Header(None),
    x_aws_secret_access_key: Optional[str] = Header(None),
    x_aws_region: Optional[str] = Header(None),
    x_aws_session_token: Optional[str] = Header(None),
):
    """Run terraform apply.
    
    CRITICAL: This must only be called after:
    1. Terraform plan succeeds
    2. User explicitly approves
    3. Checkov findings are handled (if any)
    
    This is an async operation.
    """
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    # Check approval
    if deployment.approval_status.value != "approved":
        raise HTTPException(
            status_code=403,
            detail="Deployment not approved. Call /approve before /apply."
        )

    # Check plan status
    if deployment.status != DeploymentStatus.AWAITING_APPROVAL:
        raise HTTPException(
            status_code=422,
            detail=f"Cannot apply from status: {deployment.status.value}"
        )

    # Get AWS credentials (request headers first, then server environment fallback)
    aws_env = _get_aws_credentials(
        x_aws_access_key_id=x_aws_access_key_id,
        x_aws_secret_access_key=x_aws_secret_access_key,
        x_aws_region=x_aws_region,
        x_aws_session_token=x_aws_session_token,
    )
    if not aws_env:
        raise HTTPException(
            status_code=400,
            detail="AWS credentials not configured. Please provide AWS Access Key & Secret Key or set AWS_ACCESS_KEY_ID in server environment."
        )

    # Trigger async apply
    task = run_terraform_apply.delay(deployment_id, aws_env=aws_env)

    return {
        "ok": True,
        "deployment_id": deployment_id,
        "task_id": task.id,
        "message": "Terraform apply started",
    }


# ============================================================
# Status & Outputs
# ============================================================

@router.get("/deployments/{deployment_id}/outputs")
def get_deployment_outputs(deployment_id: int, db: Session = Depends(get_db)):
    """Get terraform outputs after successful deployment."""
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    if deployment.status != DeploymentStatus.COMPLETED:
        raise HTTPException(
            status_code=422,
            detail=f"Deployment not completed. Current status: {deployment.status.value}"
        )

    return {
        "deployment_id": deployment_id,
        "status": deployment.status.value,
        "terraform_outputs": deployment.terraform_outputs or {},
        "application_url": deployment.terraform_outputs.get("application_url") if deployment.terraform_outputs else None,
    }


# ============================================================
# Cancellation
# ============================================================

@router.post("/deployments/{deployment_id}/cancel")
def cancel_deployment(deployment_id: int, db: Session = Depends(get_db)):
    """Cancel a pending deployment."""
    result = DeploymentService.cancel(db, deployment_id)
    if not result["ok"]:
        raise HTTPException(status_code=400, detail=result.get("errors", ["Cancellation failed"]))
    return result["record"]


# ============================================================
# Helpers
# ============================================================

def _get_aws_credentials(
    x_aws_access_key_id: Optional[str] = None,
    x_aws_secret_access_key: Optional[str] = None,
    x_aws_region: Optional[str] = None,
    x_aws_session_token: Optional[str] = None,
) -> Optional[Dict[str, str]]:
    """Extract AWS credentials with priority:
    1. User-supplied request headers (BYOC for per-user safety)
    2. Server environment variables (fallback for local showcase / demo)
    
    Returns:
        Dict with AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION, (AWS_SESSION_TOKEN)
        or None if not configured
    """
    # 1. Check user request headers
    if x_aws_access_key_id and x_aws_secret_access_key:
        creds = {
            "AWS_ACCESS_KEY_ID": x_aws_access_key_id.strip(),
            "AWS_SECRET_ACCESS_KEY": x_aws_secret_access_key.strip(),
            "AWS_DEFAULT_REGION": (x_aws_region or os.getenv("AWS_DEFAULT_REGION", "ap-south-1")).strip(),
        }
        if x_aws_session_token:
            creds["AWS_SESSION_TOKEN"] = x_aws_session_token.strip()
        return creds

    # 2. Showcase / Demo fallback from server environment
    access_key = os.getenv("AWS_ACCESS_KEY_ID")
    secret_key = os.getenv("AWS_SECRET_ACCESS_KEY")
    region = os.getenv("AWS_DEFAULT_REGION", "ap-south-1")

    if access_key and secret_key:
        return {
            "AWS_ACCESS_KEY_ID": access_key,
            "AWS_SECRET_ACCESS_KEY": secret_key,
            "AWS_DEFAULT_REGION": region,
        }

    return None


# ============================================================
# Destroy Infrastructure
# ============================================================

@router.post("/deployments/{deployment_id}/destroy")
def destroy_deployment(
    deployment_id: int,
    db: Session = Depends(get_db),
    x_aws_access_key_id: Optional[str] = Header(None),
    x_aws_secret_access_key: Optional[str] = Header(None),
    x_aws_region: Optional[str] = Header(None),
    x_aws_session_token: Optional[str] = Header(None),
):
    """Destroy all AWS infrastructure created by this deployment (terraform destroy).

    Requires the deployment to be in 'completed' or 'failed' status and the
    terraform state to still exist in the working directory.
    """
    deployment = DeploymentService.get(db, deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")

    if deployment.status not in (DeploymentStatus.COMPLETED, DeploymentStatus.FAILED, "completed", "failed"):
        status_val = deployment.status.value if hasattr(deployment.status, "value") else str(deployment.status)
        raise HTTPException(
            status_code=400,
            detail=f"Can only destroy 'completed' or 'failed' deployments. Current status: {status_val}",
        )

    # Build AWS credentials
    aws_env = _get_aws_credentials(x_aws_access_key_id, x_aws_secret_access_key, x_aws_region, x_aws_session_token)
    if not aws_env:
        raise HTTPException(status_code=400, detail="AWS credentials are required to destroy infrastructure.")

    executor = TerraformExecutor()
    deploy_dir = executor.ensure_working_directory(deployment_id)

    import os as _os
    state_file = _os.path.join(deploy_dir, "terraform.tfstate")
    if not _os.path.exists(state_file):
        raise HTTPException(
            status_code=404,
            detail="Terraform state not found. The infrastructure may have already been destroyed or was never applied.",
        )

    # Mark as destroying
    deployment.status = DeploymentStatus.RUNNING
    deployment.apply_status = "destroying"
    deployment.error_message = None
    db.commit()

    # Run terraform destroy (sync – runs up to 10 min)
    success, output = executor.destroy(deployment_id, aws_env=aws_env, auto_approve=True)

    if success:
        deployment.status = DeploymentStatus.COMPLETED
        deployment.apply_status = "destroyed"
        deployment.terraform_outputs = {}
        db.commit()
        return {"ok": True, "message": "Infrastructure destroyed successfully.", "output": output[-3000:]}
    else:
        deployment.status = DeploymentStatus.FAILED
        deployment.apply_status = "destroy_failed"
        deployment.error_message = output[-2000:]
        db.commit()
        raise HTTPException(status_code=500, detail={"message": "Terraform destroy failed.", "output": output[-3000:]})

