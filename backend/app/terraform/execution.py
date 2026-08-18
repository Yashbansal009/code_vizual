"""Terraform execution engine — runs terraform plan and apply operations."""
import os
import subprocess
import tempfile
import json
from typing import Dict, Any, Tuple, Optional
from pathlib import Path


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
            init_result = subprocess.run(
                ["terraform", "init", "-no-color"],
                cwd=deploy_dir,
                capture_output=True,
                text=True,
                timeout=120,
                env=env,
            )
            
            if init_result.returncode != 0:
                return False, {
                    "success": False,
                    "error": f"Terraform init failed: {init_result.stderr or init_result.stdout}",
                }
            
            # Run plan
            result = subprocess.run(
                ["terraform", "plan", "-no-color", "-json"],
                cwd=deploy_dir,
                capture_output=True,
                text=True,
                timeout=300,
                env=env,
            )
            
            plan_output = result.stdout + result.stderr
            
            if result.returncode != 0:
                return False, {
                    "success": False,
                    "plan_output": plan_output,
                    "error": "Terraform plan failed",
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
            # Build command
            cmd = ["terraform", "apply", "-no-color"]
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
            
            apply_output = result.stdout + result.stderr
            
            if result.returncode != 0:
                return False, {
                    "success": False,
                    "apply_output": apply_output,
                    "error": "Terraform apply failed",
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


def _parse_plan_output(output: str) -> Dict[str, int]:
    """Parse terraform plan output to extract resource change counts.
    
    Looks for summary line: "Plan: X to add, Y to change, Z to destroy."
    """
    try:
        for line in output.split("\n"):
            if "Plan:" in line:
                # Expected format: "Plan: 5 to add, 0 to change, 0 to destroy."
                parts = line.split(":")
                if len(parts) > 1:
                    summary = parts[1].strip()
                    # Extract numbers
                    to_add = 0
                    to_change = 0
                    to_destroy = 0
                    
                    if " to add" in summary:
                        to_add = int(summary.split(" to add")[0].strip().split()[-1])
                    if " to change" in summary:
                        to_change = int(summary.split(" to change")[0].strip().split()[-1])
                    if " to destroy" in summary:
                        to_destroy = int(summary.split(" to destroy")[0].strip().split()[-1])
                    
                    return {
                        "to_add": to_add,
                        "to_change": to_change,
                        "to_destroy": to_destroy,
                    }
        
        return {"to_add": 0, "to_change": 0, "to_destroy": 0}
    except Exception:
        return {"to_add": 0, "to_change": 0, "to_destroy": 0}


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
