"""Deterministic Validation Engine — runs all rules and aggregates findings."""
from typing import List
from app.schemas.architecture import ArchitectureSchema
from app.validation.schemas import ValidationFinding, ValidationResult
from app.validation.rules import (
    public_database,
    public_bucket,
    open_security_group,
    missing_security_group,
    missing_backup,
    ec2_application,
)

# Registry of all rules — add new rules here
_RULES = [
    public_database,
    public_bucket,
    open_security_group,
    missing_security_group,
    missing_backup,
    ec2_application,
]


def validate(architecture: ArchitectureSchema) -> ValidationResult:
    """Run all deterministic validation rules and return a structured result.

    The same architecture input always produces the same findings.
    AI is never involved in this process.
    """
    seen_ids = set()
    unique_resources = []
    for r in architecture.resources:
        if r.id not in seen_ids:
            seen_ids.add(r.id)
            unique_resources.append(r)
    clean_arch = architecture.model_copy(update={"resources": unique_resources})

    findings: List[ValidationFinding] = []
    for rule in _RULES:
        try:
            rule_findings = rule.check(clean_arch)
            findings.extend(rule_findings)
        except Exception as exc:
            # A broken rule must never crash validation
            findings.append(ValidationFinding(
                rule_id="RULE_ERROR",
                severity=__import__("app.validation.schemas", fromlist=["Severity"]).Severity.INFO,
                title=f"Rule '{getattr(rule, 'RULE_ID', str(rule))}' failed",
                description=f"Internal error running rule: {exc}",
            ))
    return ValidationResult.from_findings(findings)
