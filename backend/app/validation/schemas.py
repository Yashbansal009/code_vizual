"""Validation schemas — structured findings and results."""
from enum import Enum
from typing import List, Optional
from pydantic import BaseModel


class Severity(str, Enum):
    ERROR = "error"      # Blocks Terraform generation
    WARNING = "warning"  # Allows Terraform generation but noted
    INFO = "info"        # Informational only


class ValidationFinding(BaseModel):
    rule_id: str
    severity: Severity
    title: str
    description: str
    resource_id: Optional[str] = None
    resource_name: Optional[str] = None


class ValidationResult(BaseModel):
    valid: bool                          # True if no ERROR-level findings
    error_count: int
    warning_count: int
    info_count: int
    findings: List[ValidationFinding] = []
    can_generate_terraform: bool         # True if no ERROR findings

    @classmethod
    def from_findings(cls, findings: List[ValidationFinding]) -> "ValidationResult":
        errors = [f for f in findings if f.severity == Severity.ERROR]
        warnings = [f for f in findings if f.severity == Severity.WARNING]
        infos = [f for f in findings if f.severity == Severity.INFO]
        return cls(
            valid=len(errors) == 0,
            error_count=len(errors),
            warning_count=len(warnings),
            info_count=len(infos),
            findings=findings,
            can_generate_terraform=len(errors) == 0,
        )
