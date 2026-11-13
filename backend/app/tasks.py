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


import re


def _patch_terraform_files(raw_files: Optional[Dict[str, str]], deployment: Any) -> Dict[str, str]:
    """Patch stored terraform files to enforce Free Tier safe settings and fix deprecated versions."""
    patched = {}
    for fname, content in (raw_files or {}).items():
        if fname == "main.tf" and content:
            # Replace any medium/large/other non-micro RDS instance classes with db.t3.micro
            content = re.sub(
                r'(instance_class\s*=\s*)"db\.[a-z0-9]+\.(medium|large|xlarge|[0-9]+xlarge)"',
                r'\1"db.t3.micro"',
                content,
            )
            # PostgreSQL 16 does not support db.t2.micro; map db.t2.micro to db.t3.micro
            if 'engine = "postgres"' in content or 'engine = "postgresql"' in content or 'engine            = "postgres"' in content:
                content = re.sub(
                    r'(instance_class\s*=\s*)"db\.t2\.micro"',
                    r'\1"db.t3.micro"',
                    content,
                )
            # Normalize PostgreSQL 16 minor versions (e.g., 16.1) to major version "16"
            # AWS RDS deprecates old minor versions like 16.1 and fails with:
            # "InvalidParameterCombination: Cannot find version 16.1 for postgres"
            content = re.sub(
                r'(engine_version\s*=\s*)"16(\.[0-9]+)?"',
                r'\1"16"',
                content,
            )
            # Prevent AWS resource name collisions:
            # Replace static 'identifier = "rds-database"' with 'identifier_prefix = "rds-db-"'
            content = re.sub(
                r'identifier\s*=\s*"rds-database"',
                'identifier_prefix   = "rds-db-"',
                content,
            )
            # Replace static 'name = "load-balancer"' with 'name_prefix = "app-lb"'
            content = re.sub(
                r'name\s*=\s*"load-balancer"',
                'name_prefix        = "app-lb"',
                content,
            )
            # Replace static 'name = "load-balancer-tg..."' with 'name_prefix = "app-tg"'
            content = re.sub(
                r'name\s*=\s*"load-balancer-tg[^"]*"',
                'name_prefix = "app-tg"',
                content,
            )
            # Replace static 'name = "rds-subnet-group..."' with 'name_prefix = "rds-sng-"'
            content = re.sub(
                r'name\s*=\s*"rds-subnet-group[^"]*"',
                'name_prefix = "rds-sng-"',
                content,
            )
            # Prevent S3 bucket name collision: replace static 'bucket = "s3-bucket"' with bucket_prefix
            content = re.sub(
                r'bucket\s*=\s*"(s3-bucket|s3|my-bucket|bucket)"',
                'bucket_prefix = "s3-bucket-"',
                content,
            )
            # Ensure auto_minor_version_upgrade is true so AWS chooses supported minor versions
            content = re.sub(
                r'auto_minor_version_upgrade\s*=\s*false',
                'auto_minor_version_upgrade  = true',
                content,
            )
            # Also fix storage_type: gp2 is free-tier standard
            content = re.sub(
                r'(storage_type\s*=\s*)"gp3"',
                r'\1"gp2"',
                content,
            )
            # Remove storage_encrypted = true (not supported on free tier)
            content = re.sub(
                r'\n\s*storage_encrypted\s*=\s*true\n',
                '\n  storage_encrypted = false\n',
                content,
            )
            # Ensure RDS DB subnet group exists to prevent 'InvalidSubnet: No default subnet detected in VPC'
            if 'resource "aws_db_instance"' in content:
                arch_id = getattr(deployment, "architecture_id", None)
                if 'aws_db_subnet_group' not in content:
                    subnet_grp = f'''# --- RDS DB Subnet Group Auto-Provisioned ---
resource "aws_db_subnet_group" "rds_subnet_group" {{
  name_prefix = "rds-sng-"
  description = "DB subnet group for RDS database"
  subnet_ids  = [aws_subnet.main.id, aws_subnet.subnet_b.id]

  tags = {{
    Name        = "rds-subnet-group"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}

'''
                    content = re.sub(
                        r'(resource\s+"aws_db_instance")',
                        subnet_grp + r'\1',
                        content,
                        count=1,
                    )
                if 'db_subnet_group_name' not in content:
                    content = re.sub(
                        r'(resource\s+"aws_db_instance"\s+"[^"]+"\s*\{)',
                        r'\1\n  db_subnet_group_name = aws_db_subnet_group.rds_subnet_group.name',
                        content,
                    )
                if 'ignore_changes' not in content:
                    content = re.sub(
                        r'(resource\s+"aws_db_instance"\s+"[^"]+"\s*\{[\s\S]*?)(\n\})',
                        r'\1\n  lifecycle {\n    ignore_changes = [\n      engine_version,\n    ]\n  }\2',
                        content,
                    )
            # Ensure unique subnet CIDRs across all aws_subnet resources in main.tf
            if 'resource "aws_subnet"' in content:
                seen_cidrs = set()
                next_cidr_idx = 3

                def _dedup_subnet_cidr(match):
                    nonlocal next_cidr_idx
                    prefix = match.group(1)
                    curr_cidr = match.group(2)
                    if curr_cidr in seen_cidrs:
                        while f"10.0.{next_cidr_idx}.0/24" in seen_cidrs:
                            next_cidr_idx += 1
                        curr_cidr = f"10.0.{next_cidr_idx}.0/24"
                        next_cidr_idx += 1
                    seen_cidrs.add(curr_cidr)
                    return f'{prefix}"{curr_cidr}"'

                content = re.sub(
                    r'(resource\s+"aws_subnet"\s+"[^"]+"\s*\{[\s\S]*?cidr_block\s*=\s*)"([^"]+)"',
                    _dedup_subnet_cidr,
                    content,
                )
            # Ensure target group health check uses "/" and matcher "200-399"
            if 'resource "aws_lb_target_group"' in content:
                content = re.sub(r'path\s*=\s*"/health"', 'path                = "/"', content)
                if 'matcher' not in content:
                    content = re.sub(
                        r'(health_check\s*\{[\s\S]*?interval\s*=\s*\d+)',
                        r'\1\n    matcher             = "200-399"',
                        content,
                    )
            # Ensure cloudvisual-demo container maps host 80 to container port 8080
            if 'cloudvisual-demo' in content and '-p 80:80 ' in content:
                content = content.replace('-p 80:80 ', '-p 80:8080 ')
        patched[fname] = content
    return patched


def _prepare_deployment_dir(executor: TerraformExecutor, db: Any, deployment: Any, deployment_id: int, patched_files: Dict[str, str]) -> str:
    """Write terraform files and inherit existing tfstate from previous deployments of the same architecture."""
    import shutil
    deploy_dir = executor.ensure_working_directory(deployment_id)

    # Inherit existing terraform.tfstate from previous deployments of the same architecture ONLY if active and completed
    arch_id = getattr(deployment, "architecture_id", None)
    new_state_file = os.path.join(deploy_dir, "terraform.tfstate")
    active_prev = None
    if arch_id:
        prev_deps = DeploymentService.list_for_architecture(db, arch_id)
        for prev in prev_deps:
            if (
                prev.id != deployment_id
                and prev.status in (DeploymentStatus.COMPLETED, "completed")
                and getattr(prev, "apply_status", None) not in ("destroyed", "failed", "destroying")
            ):
                prev_state = os.path.join(executor.working_dir, str(prev.id), "terraform.tfstate")
                if os.path.exists(prev_state) and os.path.getsize(prev_state) > 0:
                    active_prev = prev
                    break

    if active_prev:
        prev_state = os.path.join(executor.working_dir, str(active_prev.id), "terraform.tfstate")
        shutil.copy2(prev_state, new_state_file)
        prev_tf_dir = os.path.join(executor.working_dir, str(active_prev.id), ".terraform")
        new_tf_dir = os.path.join(deploy_dir, ".terraform")
        if os.path.exists(prev_tf_dir) and not os.path.exists(new_tf_dir):
            try:
                shutil.copytree(prev_tf_dir, new_tf_dir)
            except Exception:
                pass
        # Keep the provider selection made by the successful deployment. Without
        # this lock file, every redeploy asks the Terraform Registry to resolve
        # the provider version again, adding latency and making deploys depend on
        # registry DNS being available.
        prev_lock_file = os.path.join(executor.working_dir, str(active_prev.id), ".terraform.lock.hcl")
        new_lock_file = os.path.join(deploy_dir, ".terraform.lock.hcl")
        if os.path.isfile(prev_lock_file) and not os.path.exists(new_lock_file):
            shutil.copy2(prev_lock_file, new_lock_file)
    else:
        # No prior active deployment — clean any stale state files or broken provider files left over in deploy_dir
        for fname in ("terraform.tfstate", "terraform.tfstate.backup", ".terraform.lock.hcl"):
            fpath = os.path.join(deploy_dir, fname)
            if os.path.exists(fpath):
                try:
                    os.remove(fpath)
                except OSError:
                    pass
        tf_dir = os.path.join(deploy_dir, ".terraform")
        if os.path.exists(tf_dir):
            has_broken = False
            for root, dirs, files in os.walk(tf_dir):
                for f in files + dirs:
                    p = os.path.join(root, f)
                    if os.path.islink(p) and not os.path.exists(p):
                        has_broken = True
                        break
                if has_broken:
                    break
            if has_broken:
                shutil.rmtree(tf_dir, ignore_errors=True)

    for filename, content in patched_files.items():
        filepath = os.path.join(deploy_dir, filename)
        with open(filepath, "w") as f:
            f.write(content)

    return deploy_dir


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

        # Write terraform files with free-tier and engine version patches
        executor = TerraformExecutor()
        patched_files = _patch_terraform_files(terraform_gen.terraform_files, deployment)
        terraform_gen.terraform_files = patched_files
        db.commit()
        terraform_dir = _prepare_deployment_dir(executor, db, deployment, deployment_id, patched_files)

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
        patched_files = _patch_terraform_files(terraform_gen.terraform_files, deployment)
        terraform_gen.terraform_files = patched_files
        db.commit()
        terraform_dir = _prepare_deployment_dir(executor, db, deployment, deployment_id, patched_files)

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
