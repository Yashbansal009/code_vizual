"""Deployment service — handles deployment workflow orchestration."""
from sqlalchemy.orm import Session
from typing import Optional, Dict, Any
from app.models.deployment import (
    Deployment, 
    TerraformGeneration, 
    DeploymentApproval,
    AuditLog,
    DeploymentMode,
    DeploymentStatus,
    ApprovalStatus,
)
from app.models.architecture import Architecture
from app.schemas.architecture import ArchitectureSchema
from pydantic import BaseModel
from datetime import datetime


class DeploymentCreateRequest(BaseModel):
    """Request to create a deployment."""
    mode: DeploymentMode = DeploymentMode.GENERATE_ONLY
    application_name: Optional[str] = None
    container_image: Optional[str] = None


class DeploymentResponse(BaseModel):
    """Response containing deployment details."""
    id: int
    architecture_id: int
    mode: str
    status: str
    application_name: Optional[str]
    container_image: Optional[str]
    approval_status: str
    plan_summary: Optional[Dict[str, Any]]
    apply_status: Optional[str]
    error_message: Optional[str]
    terraform_outputs: Optional[Dict[str, Any]]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class DeploymentService:
    """Service for deployment operations."""

    @staticmethod
    def create(db: Session, architecture_id: int, request: DeploymentCreateRequest) -> Dict[str, Any]:
        """Create a new deployment."""
        arch = db.query(Architecture).filter(Architecture.id == architecture_id).first()
        if not arch:
            return {"ok": False, "errors": ["Architecture not found"]}

        # Parse architecture to validate
        try:
            architecture = ArchitectureSchema.model_validate(arch.architecture_json)
        except Exception as e:
            return {"ok": False, "errors": [f"Invalid architecture JSON: {str(e)}"]}

        # Validate ECR image if application deployment
        if request.mode == DeploymentMode.DEPLOY and request.container_image:
            if not _is_valid_ecr_uri(request.container_image):
                return {"ok": False, "errors": ["Invalid ECR image URI format"]}

        # Create deployment
        deployment = Deployment(
            architecture_id=architecture_id,
            mode=request.mode,
            application_name=request.application_name,
            container_image=request.container_image,
            status=DeploymentStatus.QUEUED,
        )
        db.add(deployment)
        db.flush()  # Get the ID

        # Log creation event
        DeploymentService._log_event(
            db,
            deployment.id,
            "deployment_created",
            {
                "mode": request.mode.value,
                "application_name": request.application_name,
            }
        )

        db.commit()
        return {"ok": True, "record": DeploymentResponse.model_validate(deployment)}

    @staticmethod
    def get(db: Session, deployment_id: int) -> Optional[Deployment]:
        """Retrieve a deployment by ID."""
        return db.query(Deployment).filter(Deployment.id == deployment_id).first()

    @staticmethod
    def list_for_architecture(db: Session, architecture_id: int) -> list[Deployment]:
        """List all deployments for an architecture."""
        return db.query(Deployment).filter(Deployment.architecture_id == architecture_id).order_by(Deployment.created_at.desc()).all()

    @staticmethod
    def list_all(db: Session) -> list[Deployment]:
        """List all deployments."""
        return db.query(Deployment).order_by(Deployment.created_at.desc()).all()

    @staticmethod
    def update_status(db: Session, deployment_id: int, status: DeploymentStatus, error_message: Optional[str] = None) -> Optional[Deployment]:
        """Update deployment status."""
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return None
        
        deployment.status = status
        if error_message:
            deployment.error_message = error_message
        deployment.updated_at = datetime.utcnow()
        
        # Log status change
        DeploymentService._log_event(
            db,
            deployment_id,
            f"status_changed_to_{status.value}",
            {"previous_status": deployment.status.value} if hasattr(deployment, "_previous_status") else None
        )
        
        db.commit()
        return deployment

    @staticmethod
    def set_plan_summary(db: Session, deployment_id: int, plan_summary: Dict[str, Any]) -> Optional[Deployment]:
        """Set the plan summary and transition to plan_ready."""
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return None
        
        deployment.plan_summary = plan_summary
        deployment.status = DeploymentStatus.PLAN_READY
        deployment.updated_at = datetime.utcnow()
        
        DeploymentService._log_event(
            db,
            deployment_id,
            "plan_generated",
            {"plan_summary": plan_summary}
        )
        
        db.commit()
        return deployment

    @staticmethod
    def approve(db: Session, deployment_id: int, reason: Optional[str] = None, security_override: bool = False, override_reason: Optional[str] = None) -> Dict[str, Any]:
        """Approve a deployment."""
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return {"ok": False, "errors": ["Deployment not found"]}

        if deployment.approval_status == ApprovalStatus.APPROVED:
            return {"ok": False, "errors": ["Deployment already approved"]}

        # Record approval
        approval = DeploymentApproval(
            deployment_id=deployment_id,
            status=ApprovalStatus.APPROVED,
            reason=reason,
            security_override=security_override,
            override_reason=override_reason,
        )
        db.add(approval)
        
        # Update deployment
        deployment.approval_status = ApprovalStatus.APPROVED
        deployment.status = DeploymentStatus.AWAITING_APPROVAL
        deployment.updated_at = datetime.utcnow()

        DeploymentService._log_event(
            db,
            deployment_id,
            "deployment_approved",
            {
                "reason": reason,
                "security_override": security_override,
                "override_reason": override_reason,
            }
        )

        db.commit()
        return {"ok": True, "record": DeploymentResponse.model_validate(deployment)}

    @staticmethod
    def reject(db: Session, deployment_id: int, reason: Optional[str] = None) -> Dict[str, Any]:
        """Reject a deployment."""
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return {"ok": False, "errors": ["Deployment not found"]}

        approval = DeploymentApproval(
            deployment_id=deployment_id,
            status=ApprovalStatus.REJECTED,
            reason=reason,
        )
        db.add(approval)
        
        deployment.approval_status = ApprovalStatus.REJECTED
        deployment.status = DeploymentStatus.CANCELLED
        deployment.updated_at = datetime.utcnow()

        DeploymentService._log_event(
            db,
            deployment_id,
            "deployment_rejected",
            {"reason": reason}
        )

        db.commit()
        return {"ok": True, "record": DeploymentResponse.model_validate(deployment)}

    @staticmethod
    def set_terraform_generation(db: Session, deployment_id: int, terraform_generation_id: int) -> Optional[Deployment]:
        """Associate a terraform generation with the deployment."""
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return None
        
        deployment.terraform_generation_id = terraform_generation_id
        deployment.updated_at = datetime.utcnow()
        
        db.commit()
        return deployment

    @staticmethod
    def set_outputs(db: Session, deployment_id: int, outputs: Dict[str, Any]) -> Optional[Deployment]:
        """Set terraform outputs after successful apply."""
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return None
        
        deployment.terraform_outputs = outputs
        deployment.apply_status = "success"
        deployment.status = DeploymentStatus.COMPLETED
        deployment.updated_at = datetime.utcnow()
        
        DeploymentService._log_event(
            db,
            deployment_id,
            "deployment_completed",
            {"outputs": outputs}
        )
        
        db.commit()
        return deployment

    @staticmethod
    def mark_apply_failed(db: Session, deployment_id: int, error_message: str) -> Optional[Deployment]:
        """Mark deployment apply as failed."""
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return None
        
        deployment.apply_status = "failed"
        deployment.status = DeploymentStatus.FAILED
        deployment.error_message = error_message
        deployment.updated_at = datetime.utcnow()
        
        DeploymentService._log_event(
            db,
            deployment_id,
            "deployment_failed",
            {"error_message": error_message}
        )
        
        db.commit()
        return deployment

    @staticmethod
    def cancel(db: Session, deployment_id: int, reason: Optional[str] = None) -> Dict[str, Any]:
        """Cancel a deployment."""
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return {"ok": False, "errors": ["Deployment not found"]}

        if deployment.status in [DeploymentStatus.COMPLETED, DeploymentStatus.FAILED, DeploymentStatus.CANCELLED]:
            return {"ok": False, "errors": [f"Cannot cancel deployment in {deployment.status.value} status"]}

        deployment.status = DeploymentStatus.CANCELLED
        deployment.updated_at = datetime.utcnow()

        DeploymentService._log_event(
            db,
            deployment_id,
            "deployment_cancelled",
            {"reason": reason}
        )

        db.commit()
        return {"ok": True, "record": DeploymentResponse.model_validate(deployment)}

    @staticmethod
    def _log_event(db: Session, deployment_id: int, event_type: str, event_details: Optional[Dict[str, Any]] = None) -> None:
        """Log an audit event (internal)."""
        log = AuditLog(
            deployment_id=deployment_id,
            event_type=event_type,
            event_details=event_details,
        )
        db.add(log)


def _is_valid_ecr_uri(uri: str) -> bool:
    """Validate ECR image URI format.
    
    Expected format: 123456789012.dkr.ecr.region.amazonaws.com/repo:tag
    or: 123456789012.dkr.ecr.region.amazonaws.com/repo@digest
    """
    if not uri or not isinstance(uri, str):
        return False
    
    # Must contain .dkr.ecr. and .amazonaws.com
    if ".dkr.ecr." not in uri or ".amazonaws.com" not in uri:
        return False
    
    # Must have at least repo name
    parts = uri.split("/")
    if len(parts) < 2:
        return False
    
    # Repository name must exist
    repo_with_tag = parts[-1]
    if not repo_with_tag or " " in repo_with_tag:
        return False
    
    return True
