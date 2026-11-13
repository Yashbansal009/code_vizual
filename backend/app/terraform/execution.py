"""Terraform execution engine — runs terraform plan and apply operations."""
import os
import re
import subprocess
import tempfile
import json
import time
from typing import Dict, Any, Tuple, Optional
from pathlib import Path


def _enable_s3_bucket_force_destroy(main_tf: str) -> str:
    """Allow Terraform to delete generated S3 buckets that still contain objects."""
    bucket_block = re.compile(
        r'(?ms)(^resource\s+"aws_s3_bucket"\s+"[^"]+"\s*\{\r?\n)(.*?)(^\})'
    )

    def enable_force_destroy(match: re.Match) -> str:
        header, body, closing = match.groups()
        if re.search(r"(?m)^\s*force_destroy\s*=", body):
            return match.group(0)
        return f"{header}  force_destroy = true\n{body}{closing}"

    return bucket_block.sub(enable_force_destroy, main_tf)


class TerraformExecutor:
    """Handles terraform plan/apply execution with state management."""

    def __init__(self, working_dir: Optional[str] = None):
        """Initialize executor with optional working directory.
        
        If working_dir not provided, uses /tmp/terraform/{deployment_id}
        """
        self.working_dir = working_dir or "/tmp/terraform"

    def ensure_working_directory(self, deployment_id: int) -> str:
        """Ensure deployment working directory exists and return path."""
        deploy_dir = os.path.join(self.working_dir, str(deployment_id))
        Path(deploy_dir).mkdir(parents=True, exist_ok=True)
        return deploy_dir

    def write_terraform_files(self, deployment_id: int, terraform_files: Dict[str, str]) -> str:
        """Write terraform files to working directory."""
        deploy_dir = self.ensure_working_directory(deployment_id)
        
        for filename, content in terraform_files.items():
            filepath = os.path.join(deploy_dir, filename)
            with open(filepath, "w") as f:
                f.write(content)
        
        return deploy_dir

    def _clean_stale_state(self, deploy_dir: str) -> None:
        """Remove stale Terraform state before a fresh run.

        A failed previous deployment leaves behind a terraform.tfstate that
        references AWS ARNs that may no longer exist. Terraform tries to
        refresh those resources and raises 'not a valid ARN' errors.
        Deleting the state forces a clean deploy. Keep the provider dependency
        lock file; it is not state and avoids unnecessary registry lookups.
        """
        stale_files = ["terraform.tfstate", "terraform.tfstate.backup"]
        for fname in stale_files:
            fpath = os.path.join(deploy_dir, fname)
            try:
                if os.path.exists(fpath):
                    os.remove(fpath)
            except OSError:
                pass  # best-effort

    def _run_terraform_init(self, deploy_dir: str, env: Optional[Dict[str, str]] = None) -> Tuple[bool, str]:
        """Run terraform init with automatic self-healing if provider files or symlinks are corrupted."""
        import shutil
        run_env = os.environ.copy()
        if env:
            run_env.update(env)
        if "/usr/local/bin" not in run_env.get("PATH", ""):
            run_env["PATH"] = f"/usr/local/bin:{run_env.get('PATH', '')}"

        corrupt_indicators = ("file exists", "failed to install provider", "mkdir", "lock")
        network_indicators = (
            "failed to request discovery",
            "could not connect to registry.terraform.io",
            "lookup registry.terraform.io",
            "connection reset",
            "tls handshake timeout",
            "network is unreachable",
        )
        cache_repaired = False

        # Registry DNS can fail briefly after a local rebuild or container restart.
        # Retry only those transient failures so the user does not need to launch
        # the whole deployment again.
        for attempt in range(3):
            init_result = subprocess.run(
                ["terraform", "init", "-no-color"],
                cwd=deploy_dir,
                capture_output=True,
                text=True,
                timeout=180 if attempt == 0 else 240,
                env=run_env,
            )
            if init_result.returncode == 0:
                return True, ""

            init_err = init_result.stderr or init_result.stdout
            lower_err = init_err.lower()

            # If provider installation failed due to corrupted .terraform files,
            # clear them once before retrying init.
            if not cache_repaired and any(ind in lower_err for ind in corrupt_indicators):
                tf_dir = os.path.join(deploy_dir, ".terraform")
                lock_file = os.path.join(deploy_dir, ".terraform.lock.hcl")
                if os.path.exists(tf_dir):
                    shutil.rmtree(tf_dir, ignore_errors=True)
                if os.path.exists(lock_file):
                    try:
                        os.remove(lock_file)
                    except OSError:
                        pass
                cache_repaired = True
                continue

            if attempt < 2 and any(ind in lower_err for ind in network_indicators):
                time.sleep(2 ** attempt)
                continue

            return False, init_err

        return False, init_err

    def validate(self, deployment_id: int) -> Tuple[bool, str]:
        """Run terraform validate.
        
        Returns (success: bool, output: str)
        """
        deploy_dir = self.ensure_working_directory(deployment_id)
        
        try:
            result = subprocess.run(
                ["terraform", "validate"],
                cwd=deploy_dir,
                capture_output=True,
                text=True,
                timeout=60,
            )
            
            if result.returncode == 0:
                return True, "Terraform configuration is valid"
            else:
                return False, result.stderr or result.stdout
        except subprocess.TimeoutExpired:
            return False, "Terraform validate timed out"
        except Exception as e:
            return False, str(e)

    def format(self, deployment_id: int) -> Tuple[bool, str]:
        """Run terraform fmt.
        
        Returns (success: bool, output: str)
        """
        deploy_dir = self.ensure_working_directory(deployment_id)
        
        try:
            result = subprocess.run(
                ["terraform", "fmt", "-check"],
                cwd=deploy_dir,
                capture_output=True,
                text=True,
                timeout=60,
            )
            
            # fmt -check returns 0 if formatted correctly
            if result.returncode == 0:
                return True, "Terraform code is formatted correctly"
            else:
                return False, "Terraform code is not formatted correctly"
        except subprocess.TimeoutExpired:
            return False, "Terraform format check timed out"
        except Exception as e:
            return False, str(e)

    def plan(self, deployment_id: int, aws_env: Optional[Dict[str, str]] = None) -> Tuple[bool, Dict[str, Any]]:
        """Run terraform plan.
        
        Args:
            deployment_id: Deployment ID for working directory
            aws_env: AWS environment variables (credentials)
        
        Returns (success: bool, result: dict)
            result = {
                "success": bool,
                "plan_output": str,
                "resource_changes": { "to_create": N, "to_modify": N, "to_destroy": N },
                "error": str (if failed)
            }
        """
        deploy_dir = self.ensure_working_directory(deployment_id)

        # Prepare environment
        env = os.environ.copy()
        if aws_env:
            env.update(aws_env)
        
        try:
            # Initialize terraform
            init_ok, init_err = self._run_terraform_init(deploy_dir, env)
            if not init_ok:
                return False, {
                    "success": False,
                    "error": f"Terraform init failed: {init_err}",
                }
            
            plan_file = os.path.join(deploy_dir, "deployment.tfplan")
            if os.path.exists(plan_file):
                os.remove(plan_file)

            # Run plan with high parallelism for speed
            plan_cmd = [
                "terraform", "plan", "-no-color", "-json", "-parallelism=30",
                f"-out={plan_file}",
            ]
            result = subprocess.run(
                plan_cmd,
                cwd=deploy_dir,
                capture_output=True,
                text=True,
                timeout=300,
                env=env,
            )
            
            plan_output = result.stdout + result.stderr
            
            if result.returncode != 0:
                # If plan failed due to stale resource in state (e.g., deleted on AWS),
                # clean state and retry plan once so the deployment recovers automatically.
                stale_indicators = ("not a valid", "notfound", "does not exist", "validationerror", "invalidparametervalue")
                combined_err = (plan_output + " " + (result.stderr or "")).lower()
                state_file = os.path.join(deploy_dir, "terraform.tfstate")
                if os.path.exists(state_file) and any(ind in combined_err for ind in stale_indicators):
                    self._clean_stale_state(deploy_dir)
                    if os.path.exists(plan_file):
                        os.remove(plan_file)
                    retry_result = subprocess.run(
                        plan_cmd,
                        cwd=deploy_dir,
                        capture_output=True,
                        text=True,
                        timeout=300,
                        env=env,
                    )
                    if retry_result.returncode == 0:
                        plan_output = retry_result.stdout + retry_result.stderr
                        resource_changes = _parse_plan_output(plan_output)
                        return True, {
                            "success": True,
                            "plan_output": plan_output,
                            "resource_changes": resource_changes,
                        }
                    else:
                        plan_output = retry_result.stdout + retry_result.stderr
                        result = retry_result

                err_msg = _extract_terraform_error(plan_output, result.stderr)
                return False, {
                    "success": False,
                    "plan_output": plan_output,
                    "error": f"Terraform plan failed:\n{err_msg}",
                }
            
            # Parse plan output to extract resource changes
            resource_changes = _parse_plan_output(plan_output)
            
            return True, {
                "success": True,
                "plan_output": plan_output,
                "resource_changes": resource_changes,
            }
            
        except subprocess.TimeoutExpired:
            return False, {
                "success": False,
                "error": "Terraform plan timed out",
            }
        except Exception as e:
            return False, {
                "success": False,
                "error": str(e),
            }

    def apply(self, deployment_id: int, aws_env: Optional[Dict[str, str]] = None, auto_approve: bool = False) -> Tuple[bool, Dict[str, Any]]:
        """Run terraform apply.
        
        Args:
            deployment_id: Deployment ID for working directory
            aws_env: AWS environment variables (credentials)
            auto_approve: If True, runs with -auto-approve (should only be used after explicit approval)
        
        Returns (success: bool, result: dict)
            result = {
                "success": bool,
                "apply_output": str,
                "outputs": { "output_name": "value" },
                "error": str (if failed)
            }
        """
        deploy_dir = self.ensure_working_directory(deployment_id)

        env = os.environ.copy()
        if aws_env:
            env.update(aws_env)
        
        try:
            # The approved plan already initialized this deployment directory.
            # Re-running init here repeats provider/registry work and can fail on
            # transient registry DNS issues. Fall back to init only if the plan's
            # initialized files are missing (for example, after a volume reset).
            initialized = (
                os.path.isdir(os.path.join(deploy_dir, ".terraform"))
                and os.path.isfile(os.path.join(deploy_dir, ".terraform.lock.hcl"))
            )
            if not initialized:
                init_ok, init_err = self._run_terraform_init(deploy_dir, env)
                if not init_ok:
                    return False, {
                        "success": False,
                        "error": f"Terraform init failed: {init_err}",
                    }

            # Apply the exact plan that was reviewed and approved. Running apply
            # without a saved plan makes Terraform calculate another full plan.
            cmd = ["terraform", "apply", "-no-color", "-parallelism=30"]
            saved_plan = os.path.join(deploy_dir, "deployment.tfplan")
            has_saved_plan = auto_approve and os.path.isfile(saved_plan)
            if has_saved_plan:
                cmd.append(saved_plan)
            elif auto_approve:
                cmd.append("-auto-approve")
            
            result = subprocess.run(
                cmd,
                cwd=deploy_dir,
                capture_output=True,
                text=True,
                timeout=600,
                env=env,
            )
            
            apply_output = result.stdout + result.stderr
            
            if result.returncode != 0:
                stale_indicators = ("not a valid", "notfound", "does not exist", "validationerror", "invalidparametervalue")
                combined_err = (apply_output + " " + (result.stderr or "")).lower()
                state_file = os.path.join(deploy_dir, "terraform.tfstate")
                if os.path.exists(state_file) and any(ind in combined_err for ind in stale_indicators):
                    # A saved plan must not be silently changed after approval.
                    # Ask the caller to generate and approve a fresh plan instead.
                    if has_saved_plan:
                        err_msg = _extract_terraform_error(apply_output, result.stderr)
                        return False, {
                            "success": False,
                            "apply_output": apply_output,
                            "error": f"Terraform state changed after approval. Generate a new plan and approve it again.\n{err_msg}",
                        }
                    self._clean_stale_state(deploy_dir)
                    retry_result = subprocess.run(
                        cmd,
                        cwd=deploy_dir,
                        capture_output=True,
                        text=True,
                        timeout=600,
                        env=env,
                    )
                    if retry_result.returncode == 0:
                        apply_output = retry_result.stdout + retry_result.stderr
                        outputs = _get_terraform_outputs(deploy_dir, env)
                        return True, {
                            "success": True,
                            "apply_output": apply_output,
                            "outputs": outputs,
                        }
                    else:
                        apply_output = retry_result.stdout + retry_result.stderr
                        result = retry_result

                err_msg = _extract_terraform_error(apply_output, result.stderr)
                return False, {
                    "success": False,
                    "apply_output": apply_output,
                    "error": f"Terraform apply failed:\n{err_msg}",
                }
            
            # Retrieve outputs
            outputs = _get_terraform_outputs(deploy_dir, env)
            
            return True, {
                "success": True,
                "apply_output": apply_output,
                "outputs": outputs,
            }
            
        except subprocess.TimeoutExpired:
            return False, {
                "success": False,
                "error": "Terraform apply timed out",
            }
        except Exception as e:
            return False, {
                "success": False,
                "error": str(e),
            }
        finally:
            saved_plan = os.path.join(deploy_dir, "deployment.tfplan")
            if os.path.exists(saved_plan):
                try:
                    os.remove(saved_plan)
                except OSError:
                    pass

    def get_outputs(self, deployment_id: int, aws_env: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
        """Retrieve terraform outputs."""
        deploy_dir = self.ensure_working_directory(deployment_id)
        env = os.environ.copy()
        if aws_env:
            env.update(aws_env)
        
        return _get_terraform_outputs(deploy_dir, env)

    def destroy(self, deployment_id: int, aws_env: Optional[Dict[str, str]] = None, auto_approve: bool = False) -> Tuple[bool, str]:
        """Run terraform destroy (for cleanup/rollback).
        
        Args:
            deployment_id: Deployment ID
            aws_env: AWS environment variables
            auto_approve: If True, runs with -auto-approve
        
        Returns (success: bool, output: str)
        """
        deploy_dir = self.ensure_working_directory(deployment_id)
        env = os.environ.copy()
        if aws_env:
            env.update(aws_env)
        
        try:
            main_tf_path = os.path.join(deploy_dir, "main.tf")
            if os.path.isfile(main_tf_path):
                with open(main_tf_path, encoding="utf-8") as main_tf_file:
                    main_tf = main_tf_file.read()
                destroyable_main_tf = _enable_s3_bucket_force_destroy(main_tf)
                if destroyable_main_tf != main_tf:
                    with open(main_tf_path, "w", encoding="utf-8") as main_tf_file:
                        main_tf_file.write(destroyable_main_tf)

            cmd = ["terraform", "destroy", "-no-color"]
            if auto_approve:
                cmd.append("-auto-approve")
            
            result = subprocess.run(
                cmd,
                cwd=deploy_dir,
                capture_output=True,
                text=True,
                timeout=600,
                env=env,
            )
            
            output = result.stdout + result.stderr
            
            if result.returncode == 0:
                return True, output
            else:
                return False, output
                
        except subprocess.TimeoutExpired:
            return False, "Terraform destroy timed out"
        except Exception as e:
            return False, str(e)


def _extract_terraform_error(output: str, stderr: str = "") -> str:
    """Extract actionable error message from terraform output."""
    if stderr and stderr.strip():
        clean_err = stderr.strip()
        if "Error:" in clean_err or len(clean_err) > 10:
            return clean_err

    if not output:
        return "Unknown error (empty output)"

    # Look for "Error:" in output (Terraform standard format)
    idx = output.find("Error:")
    if idx != -1:
        return output[idx:].strip()

    lower_idx = output.lower().find("error:")
    if lower_idx != -1:
        return output[lower_idx:].strip()

    # Fallback to tail lines of output where failures reside
    lines = output.strip().splitlines()
    if len(lines) > 25:
        return "\n".join(lines[-25:])
    return output.strip()


def _parse_plan_output(output: str) -> Dict[str, int]:
    """Parse terraform plan output to extract resource change counts.
    
    Supports both human-readable text ("Plan: X to add, Y to change, Z to destroy.")
    and JSON event stream. Returns both to_create/to_add and to_modify/to_change keys.
    """
    to_create = 0
    to_modify = 0
    to_destroy = 0

    try:
        # 1. Check for JSON lines if output is JSON-streamed
        for line in output.splitlines():
            line = line.strip()
            if not line:
                continue
            if line.startswith("{") and line.endswith("}"):
                try:
                    data = json.loads(line)
                    if data.get("type") == "change_summary":
                        changes = data.get("changes", {})
                        to_create = changes.get("add", 0)
                        to_modify = changes.get("change", 0)
                        to_destroy = changes.get("remove", 0)
                        return {
                            "to_create": to_create,
                            "to_modify": to_modify,
                            "to_destroy": to_destroy,
                            "to_add": to_create,
                            "to_change": to_modify,
                        }
                except Exception:
                    pass

        # 2. Check for human-readable "Plan: X to add, Y to change, Z to destroy."
        for line in output.splitlines():
            if "Plan:" in line:
                parts = line.split(":")
                if len(parts) > 1:
                    summary = parts[1].strip()
                    if " to add" in summary:
                        to_create = int(summary.split(" to add")[0].strip().split()[-1])
                    if " to change" in summary:
                        to_modify = int(summary.split(" to change")[0].strip().split()[-1])
                    if " to destroy" in summary:
                        to_destroy = int(summary.split(" to destroy")[0].strip().split()[-1])
                    return {
                        "to_create": to_create,
                        "to_modify": to_modify,
                        "to_destroy": to_destroy,
                        "to_add": to_create,
                        "to_change": to_modify,
                    }

        return {
            "to_create": to_create,
            "to_modify": to_modify,
            "to_destroy": to_destroy,
            "to_add": to_create,
            "to_change": to_modify,
        }
    except Exception:
        return {"to_create": 0, "to_modify": 0, "to_destroy": 0, "to_add": 0, "to_change": 0}


def _get_terraform_outputs(deploy_dir: str, env: Dict[str, str]) -> Dict[str, Any]:
    """Get terraform outputs as JSON."""
    try:
        result = subprocess.run(
            ["terraform", "output", "-json"],
            cwd=deploy_dir,
            capture_output=True,
            text=True,
            timeout=30,
            env=env,
        )
        
        if result.returncode == 0 and result.stdout:
            # Parse JSON output
            outputs_json = json.loads(result.stdout)
            # Convert to simple dict (remove the 'value' wrapper if present)
            outputs = {}
            for key, val in outputs_json.items():
                if isinstance(val, dict) and "value" in val:
                    outputs[key] = val["value"]
                else:
                    outputs[key] = val
            return outputs
        else:
            return {}
    except Exception:
        return {}
