"""Rule: MISSING_BACKUP — database resources should have backup enabled."""
from typing import List
from app.schemas.architecture import ArchitectureSchema
from app.validation.schemas import ValidationFinding, Severity

RULE_ID = "MISSING_BACKUP"
DATABASE_TYPES = {"aws_rds_instance", "aws_db_instance"}


def check(architecture: ArchitectureSchema) -> List[ValidationFinding]:
    findings = []
    db_resources = [r for r in architecture.resources if r.provider_type in DATABASE_TYPES]
    for db in db_resources:
        backup_retention = db.properties.get("backup_retention_period", None)
        multi_az = db.properties.get("multi_az", False)

        if backup_retention is None or backup_retention == 0:
            findings.append(ValidationFinding(
                rule_id=RULE_ID,
                severity=Severity.WARNING,
                title="Database backup not configured",
                description=(
                    f"Resource '{db.name}' does not have backup retention configured "
                    "(backup_retention_period is 0 or not set). "
                    "Set backup_retention_period >= 7 days for production databases."
                ),
                resource_id=db.id,
                resource_name=db.name,
            ))

        if not multi_az:
            findings.append(ValidationFinding(
                rule_id=RULE_ID,
                severity=Severity.INFO,
                title="Database is not Multi-AZ",
                description=(
                    f"Resource '{db.name}' does not have Multi-AZ enabled. "
                    "For production workloads, consider enabling Multi-AZ for high availability."
                ),
                resource_id=db.id,
                resource_name=db.name,
            ))
    return findings
