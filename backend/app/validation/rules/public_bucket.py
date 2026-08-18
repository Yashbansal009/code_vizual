"""Rule: PUBLIC_BUCKET — S3 buckets should not be publicly accessible."""
from typing import List
from app.schemas.architecture import ArchitectureSchema
from app.validation.schemas import ValidationFinding, Severity

RULE_ID = "PUBLIC_BUCKET"
BUCKET_TYPES = {"aws_s3_bucket"}


def check(architecture: ArchitectureSchema) -> List[ValidationFinding]:
    findings = []
    buckets = [r for r in architecture.resources if r.provider_type in BUCKET_TYPES]
    for bucket in buckets:
        acl = bucket.properties.get("acl", "private")
        block_public = bucket.properties.get("block_public_acls", True)
        is_public = acl in ("public-read", "public-read-write") or block_public is False

        if is_public:
            findings.append(ValidationFinding(
                rule_id=RULE_ID,
                severity=Severity.ERROR,
                title="S3 bucket is publicly accessible",
                description=(
                    f"Resource '{bucket.name}' has public ACL ('{acl}') or "
                    "does not block public ACLs. Public S3 buckets can lead to "
                    "data exposure. Use private ACL and enable block public access settings."
                ),
                resource_id=bucket.id,
                resource_name=bucket.name,
            ))
        else:
            # Warn if no explicit versioning
            versioning = bucket.properties.get("versioning", None)
            if versioning is None or versioning is False:
                findings.append(ValidationFinding(
                    rule_id=RULE_ID,
                    severity=Severity.INFO,
                    title="S3 bucket versioning not enabled",
                    description=(
                        f"Resource '{bucket.name}' does not have versioning explicitly enabled. "
                        "Consider enabling versioning for data protection."
                    ),
                    resource_id=bucket.id,
                    resource_name=bucket.name,
                ))
    return findings
