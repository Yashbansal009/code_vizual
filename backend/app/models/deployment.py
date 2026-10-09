"""Phase 3 — Deployment models for tracking infrastructure deployment workflow."""
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, func, JSON, Boolean, Text, Enum as SQLEnum
from sqlalchemy.orm import relationship
from app.database.session import Base
import enum
from datetime import datetime


class DeploymentMode(str, enum.Enum):
    """Deployment mode: infrastructure only, or infrastructure + application."""
    GENERATE_ONLY = "generate_only"
    DEPLOY = "deploy"


class DeploymentStatus(str, enum.Enum):
    """Deployment workflow status."""
    QUEUED = "queued"
    RUNNING = "running"
    SECURITY_SCAN = "security_scan"
    PLAN_READY = "plan_ready"
    AWAITING_APPROVAL = "awaiting_approval"
    APPLYING = "applying"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class ApprovalStatus(str, enum.Enum):
    """Approval workflow status."""
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class Deployment(Base):
    """Tracks a single deployment job from architecture to infrastructure."""
    __tablename__ = "deployments"

    id = Column(Integer, primary_key=True, index=True)
    architecture_id = Column(Integer, ForeignKey("architectures.id", ondelete="CASCADE"), nullable=False, index=True)
    mode = Column(
        SQLEnum(DeploymentMode, values_callable=lambda x: [e.value for e in x], name="deploymentmode", create_type=False),
        nullable=False,
        default=DeploymentMode.GENERATE_ONLY,
    )
    status = Column(
        SQLEnum(DeploymentStatus, values_callable=lambda x: [e.value for e in x], name="deploymentstatus", create_type=False),
        nullable=False,
        default=DeploymentStatus.QUEUED,
    )
    
    # Application deployment metadata (if applicable)
    application_name = Column(String(255), nullable=True)
    container_image = Column(String(500), nullable=True)  # ECR image URI: 123456789012.dkr.ecr.region.amazonaws.com/repo:tag
    
    # Terraform generation metadata
    terraform_generation_id = Column(Integer, ForeignKey("terraform_generations.id"), nullable=True)
    
    # Plan and approval
    approval_status = Column(
        SQLEnum(ApprovalStatus, values_callable=lambda x: [e.value for e in x], name="approvalstatus", create_type=False),
        nullable=False,
        default=ApprovalStatus.PENDING,
    )
    plan_summary = Column(JSON, nullable=True)  # { "to_create": N, "to_modify": N, "to_destroy": N }
    
    # Execution details
    apply_status = Column(String(50), nullable=True)  # "pending", "running", "success", "failed"
    error_message = Column(Text, nullable=True)
    
    # Terraform outputs after successful apply
    terraform_outputs = Column(JSON, nullable=True)  # { "vpc_id": "vpc-...", "app_url": "http://..." }
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    architecture = relationship("Architecture", back_populates="deployments", foreign_keys=[architecture_id])
    terraform_generation = relationship("TerraformGeneration", backref="deployments", foreign_keys=[terraform_generation_id])
    approvals = relationship("DeploymentApproval", backref="deployment", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLog", backref="deployment", cascade="all, delete-orphan")


class TerraformGeneration(Base):
    """Tracks a Terraform generation event for an architecture."""
    __tablename__ = "terraform_generations"

    id = Column(Integer, primary_key=True, index=True)
    architecture_id = Column(Integer, ForeignKey("architectures.id", ondelete="CASCADE"), nullable=False, index=True)
    
    # Generated Terraform files (stored as JSONB for retrieval)
    terraform_files = Column(JSON, nullable=False)  # { "main.tf": "...", "variables.tf": "...", ... }
    
    # Validation results
    fmt_valid = Column(Boolean, nullable=False, default=False)
    validate_valid = Column(Boolean, nullable=False, default=False)
    
    # Checkov security scan
    checkov_passed = Column(Boolean, nullable=True)  # None = not scanned
    checkov_findings = Column(JSON, nullable=True)  # [ { "check_id": "...", "severity": "HIGH", ... } ]
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Relationships
    architecture = relationship("Architecture", back_populates="terraform_generations", foreign_keys=[architecture_id])


class DeploymentApproval(Base):
    """Records explicit approval or rejection of a deployment."""
    __tablename__ = "deployment_approvals"

    id = Column(Integer, primary_key=True, index=True)
    deployment_id = Column(Integer, ForeignKey("deployments.id", ondelete="CASCADE"), nullable=False, index=True)
    
    status = Column(
        SQLEnum(ApprovalStatus, values_callable=lambda x: [e.value for e in x], name="approvalstatus", create_type=False),
        nullable=False,
    )
    reason = Column(Text, nullable=True)  # Why approved/rejected
    
    # Override flag for Checkov findings
    security_override = Column(Boolean, nullable=False, default=False)
    override_reason = Column(Text, nullable=True)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    """Audit trail of deployment events for compliance and troubleshooting."""
    __tablename__ = "deployment_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    deployment_id = Column(Integer, ForeignKey("deployments.id", ondelete="CASCADE"), nullable=False, index=True)
    
    event_type = Column(String(50), nullable=False)  # e.g., "deployment_created", "plan_generated", "approved", "apply_started", "apply_completed", "apply_failed"
    event_details = Column(JSON, nullable=True)  # Event-specific data (no secrets)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now())
