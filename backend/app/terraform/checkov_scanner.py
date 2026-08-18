"""Checkov security scanning for Terraform configurations."""
import subprocess
import json
from typing import Dict, Any, List, Tuple
from pathlib import Path


class CheckovScanner:
    """Security scanning using Checkov."""

    @staticmethod
    def scan_directory(terraform_dir: str) -> Tuple[bool, Dict[str, Any]]:
        """Scan a directory of Terraform files for security issues.
        
        Args:
            terraform_dir: Path to directory containing .tf files
        
        Returns (success: bool, result: dict)
            result = {
                "passed": bool,
                "findings": [
                    {
                        "check_id": "CKV_AWS_...",
                        "severity": "CRITICAL|HIGH|MEDIUM|LOW",
                        "resource": "aws_s3_bucket.example",
                        "message": "Description of finding",
                    }
                ],
                "summary": {
                    "passed_checks": int,
                    "failed_checks": int,
                    "skipped_checks": int,
                },
                "error": str (if failed)
            }
        """
        if not Path(terraform_dir).exists():
            return False, {
                "passed": False,
                "findings": [],
                "error": f"Terraform directory does not exist: {terraform_dir}",
            }
        
        try:
            # Run checkov with JSON output
            result = subprocess.run(
                [
                    "checkov",
                    "-d", terraform_dir,
                    "-f", "*.tf",
                    "--framework", "terraform",
                    "--output", "json",
                    "--quiet",  # Suppress stdout; we only want JSON
                ],
                capture_output=True,
                text=True,
                timeout=300,
            )
            
            # Parse JSON output (available even on failure)
            try:
                output_json = json.loads(result.stdout)
            except json.JSONDecodeError:
                return False, {
                    "passed": False,
                    "findings": [],
                    "error": f"Failed to parse Checkov output",
                }
            
            # Extract results
            passed = result.returncode == 0
            findings = []
            summary = {
                "passed_checks": 0,
                "failed_checks": 0,
                "skipped_checks": 0,
            }
            
            # Parse Checkov JSON structure
            if "check_type_to_results" in output_json:
                for check_type, results in output_json["check_type_to_results"].items():
                    if check_type == "terraform":
                        # Failed checks
                        if "failed_checks" in results:
                            for check in results["failed_checks"]:
                                findings.append({
                                    "check_id": check.get("check_id", "UNKNOWN"),
                                    "severity": "HIGH",  # Checkov only has pass/fail, not severity
                                    "resource": check.get("resource", "unknown"),
                                    "message": check.get("check", ""),
                                })
                            summary["failed_checks"] = len(results["failed_checks"])
                        
                        # Passed checks
                        if "passed_checks" in results:
                            summary["passed_checks"] = len(results["passed_checks"])
                        
                        # Skipped checks
                        if "skipped_checks" in results:
                            summary["skipped_checks"] = len(results["skipped_checks"])
            
            return passed, {
                "passed": passed,
                "findings": findings,
                "summary": summary,
            }
            
        except subprocess.TimeoutExpired:
            return False, {
                "passed": False,
                "findings": [],
                "error": "Checkov scan timed out",
            }
        except Exception as e:
            return False, {
                "passed": False,
                "findings": [],
                "error": str(e),
            }

    @staticmethod
    def should_block_deployment(findings: List[Dict[str, Any]], policy: Dict[str, bool] = None) -> bool:
        """Determine if findings should block deployment based on policy.
        
        Default policy:
        - CRITICAL findings block deployment
        - HIGH findings block deployment
        - MEDIUM/LOW findings are warnings only
        """
        if policy is None:
            policy = {
                "CRITICAL": True,
                "HIGH": True,
                "MEDIUM": False,
                "LOW": False,
            }
        
        for finding in findings:
            severity = finding.get("severity", "LOW")
            if policy.get(severity, False):
                return True
        
        return False

    @staticmethod
    def filter_findings_for_display(findings: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Filter findings for frontend display (no sensitive data)."""
        display_findings = []
        for finding in findings:
            display_findings.append({
                "check_id": finding.get("check_id", ""),
                "severity": finding.get("severity", "LOW"),
                "resource": finding.get("resource", ""),
                "message": finding.get("message", ""),
            })
        return display_findings
