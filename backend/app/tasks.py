"""Celery tasks for Phase 3 long-running deployment operations."""
from app.celery_config import app
from app.database.session import SessionLocal
from app.models.deployment import Deployment, TerraformGeneration, DeploymentStatus
from app.models.project import Project  # noqa: F401 — needed so SQLAlchemy resolves Architecture.project backref
from app.services.deployment_service import DeploymentService
from app.terraform.execution import TerraformExecutor
from app.terraform.checkov_scanner import CheckovScanner
from app.schemas.architecture import ArchitectureSchema
from app.models.architecture import Architecture
import os
from typing import Optional, Dict, Any


@app.task(bind=True, name="app.tasks.run_terraform_plan")
def run_terraform_plan(self, deployment_id: int, aws_env: Optional[Dict[str, str]] = None):
    """Celery task: Run terraform plan.
    
    Args:
        deployment_id: Deployment ID
        aws_env: AWS environment variables (if provided)
    """
    db = SessionLocal()
    try:
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return {"ok": False, "error": f"Deployment {deployment_id} not found"}

        # Update status
        DeploymentService.update_status(db, deployment_id, DeploymentStatus.RUNNING)
        db.commit()

        # Get terraform generation
        terraform_gen = deployment.terraform_generation
        if not terraform_gen:
            error = "No terraform generation associated with deployment"
            DeploymentService.mark_apply_failed(db, deployment_id, error)
            db.commit()
            return {"ok": False, "error": error}

        # Write terraform files
        executor = TerraformExecutor()
        terraform_dir = executor.write_terraform_files(deployment_id, terraform_gen.terraform_files)

        # Run terraform plan
        success, plan_result = executor.plan(deployment_id, aws_env=aws_env)
        
        if not success:
            error = plan_result.get("error", "Unknown terraform plan error")
            DeploymentService.mark_apply_failed(db, deployment_id, error)
            db.commit()
            return {"ok": False, "error": error}

        # Extract plan summary
        plan_summary = plan_result.get("resource_changes", {})
        
        # Transition to plan_ready
        DeploymentService.set_plan_summary(db, deployment_id, plan_summary)
        db.commit()

        return {
            "ok": True,
            "deployment_id": deployment_id,
            "plan_summary": plan_summary,
        }

    except Exception as e:
        error = f"Terraform plan failed: {str(e)}"
        DeploymentService.mark_apply_failed(db, deployment_id, error)
        db.commit()
        return {"ok": False, "error": error}
    finally:
        db.close()


@app.task(bind=True, name="app.tasks.run_checkov_scan")
def run_checkov_scan(self, deployment_id: int, terraform_generation_id: int):
    """Celery task: Run Checkov security scan.
    
    Args:
        deployment_id: Deployment ID (for logging)
        terraform_generation_id: Terraform generation ID
    """
    db = SessionLocal()
    try:
        # Get terraform generation
        terraform_gen = db.query(TerraformGeneration).filter(
            TerraformGeneration.id == terraform_generation_id
        ).first()
        
        if not terraform_gen:
            return {"ok": False, "error": f"Terraform generation {terraform_generation_id} not found"}

        # Create a temporary directory for terraform files
        import tempfile
        with tempfile.TemporaryDirectory() as tmpdir:
            # Write terraform files
            for filename, content in terraform_gen.terraform_files.items():
                filepath = os.path.join(tmpdir, filename)
                with open(filepath, "w") as f:
                    f.write(content)

            # Run checkov
            passed, scan_result = CheckovScanner.scan_directory(tmpdir)

            # Update terraform generation with results
            terraform_gen.checkov_passed = scan_result.get("passed", False)
            terraform_gen.checkov_findings = scan_result.get("findings", [])
            db.commit()

            return {
                "ok": True,
                "deployment_id": deployment_id,
                "terraform_generation_id": terraform_generation_id,
                "passed": passed,
                "findings": scan_result.get("findings", []),
            }

    except Exception as e:
        return {"ok": False, "error": str(e)}
    finally:
        db.close()


@app.task(bind=True, name="app.tasks.run_terraform_apply")
def run_terraform_apply(self, deployment_id: int, aws_env: Optional[Dict[str, str]] = None):
    """Celery task: Run terraform apply.
    
    IMPORTANT: This task should only be called after:
    - Terraform plan succeeds
    - User explicitly approves
    - Checkov passes (or is explicitly overridden)
    
    Args:
        deployment_id: Deployment ID
        aws_env: AWS environment variables (if provided)
    """
    db = SessionLocal()
    try:
        deployment = DeploymentService.get(db, deployment_id)
        if not deployment:
            return {"ok": False, "error": f"Deployment {deployment_id} not found"}

        # Verify approval status
        if deployment.approval_status.value != "approved":
            error = "Deployment not approved. Cannot apply."
            DeploymentService.mark_apply_failed(db, deployment_id, error)
            db.commit()
            return {"ok": False, "error": error}

        # Update status
        DeploymentService.update_status(db, deployment_id, DeploymentStatus.APPLYING)
        db.commit()

        # Get terraform generation
        terraform_gen = deployment.terraform_generation
        if not terraform_gen:
            error = "No terraform generation associated with deployment"
            DeploymentService.mark_apply_failed(db, deployment_id, error)
            db.commit()
            return {"ok": False, "error": error}

        # Write terraform files
        executor = TerraformExecutor()
        terraform_dir = executor.write_terraform_files(deployment_id, terraform_gen.terraform_files)

        # Run terraform apply (with auto-approve since we already got explicit approval)
        success, apply_result = executor.apply(deployment_id, aws_env=aws_env, auto_approve=True)

        if not success:
            error = apply_result.get("error", "Unknown terraform apply error")
            DeploymentService.mark_apply_failed(db, deployment_id, error)
            db.commit()
            return {"ok": False, "error": error}

        # Get outputs
        outputs = apply_result.get("outputs", {})
        
        # Mark as completed with outputs
        DeploymentService.set_outputs(db, deployment_id, outputs)
        db.commit()

        return {
            "ok": True,
            "deployment_id": deployment_id,
            "outputs": outputs,
        }

    except Exception as e:
        error = f"Terraform apply failed: {str(e)}"
        DeploymentService.mark_apply_failed(db, deployment_id, error)
        db.commit()
        return {"ok": False, "error": error}
    finally:
        db.close()


@app.task(bind=True, name="app.tasks.validate_terraform")
def validate_terraform(self, deployment_id: int, terraform_generation_id: int):
    """Celery task: Validate Terraform configuration.
    
    Runs terraform fmt and terraform validate.
    
    Args:
        deployment_id: Deployment ID
        terraform_generation_id: Terraform generation ID
    """
    db = SessionLocal()
    try:
        # Get terraform generation
        terraform_gen = db.query(TerraformGeneration).filter(
            TerraformGeneration.id == terraform_generation_id
        ).first()
        
        if not terraform_gen:
            return {"ok": False, "error": f"Terraform generation {terraform_generation_id} not found"}

        # Create executor
        executor = TerraformExecutor()
        
        # Write terraform files
        terraform_dir = executor.write_terraform_files(deployment_id, terraform_gen.terraform_files)

        # Format check
        fmt_ok, fmt_msg = executor.format(deployment_id)
        if not fmt_ok:
            terraform_gen.fmt_valid = False
            db.commit()
            return {
                "ok": False,
                "error": f"Terraform format check failed: {fmt_msg}",
            }

        terraform_gen.fmt_valid = True

        # Validate
        validate_ok, validate_msg = executor.validate(deployment_id)
        if not validate_ok:
            terraform_gen.validate_valid = False
            db.commit()
            return {
                "ok": False,
                "error": f"Terraform validation failed: {validate_msg}",
            }

        terraform_gen.validate_valid = True
        db.commit()

        return {
            "ok": True,
            "deployment_id": deployment_id,
            "fmt_valid": True,
            "validate_valid": True,
        }

    except Exception as e:
        return {"ok": False, "error": str(e)}
    finally:
        db.close()
