"""Rule: MISSING_SECURITY_GROUP — compute resources should be associated with a security group."""
from typing import List
from app.schemas.architecture import ArchitectureSchema
from app.validation.schemas import ValidationFinding, Severity

RULE_ID = "MISSING_SECURITY_GROUP"
COMPUTE_TYPES = {"aws_instance", "aws_lb", "aws_autoscaling_group"}
SG_TYPES = {"aws_security_group"}


def check(architecture: ArchitectureSchema) -> List[ValidationFinding]:
    findings = []
    compute_resources = [r for r in architecture.resources if r.provider_type in COMPUTE_TYPES]
    if not compute_resources:
        return findings

    sg_ids = {r.id for r in architecture.resources if r.provider_type in SG_TYPES}
    if not sg_ids:
        # No security groups at all
        findings.append(ValidationFinding(
            rule_id=RULE_ID,
            severity=Severity.WARNING,
            title="No security groups defined",
            description=(
                "The architecture contains compute resources but no security groups. "
                "Add security groups to control inbound and outbound traffic."
            ),
        ))
        return findings

    # Check connections between compute and SG
    connected_compute = set()
    for conn in architecture.connections:
        if conn.from_ in sg_ids:
            connected_compute.add(conn.to)
        if conn.to in sg_ids:
            connected_compute.add(conn.from_)

    for resource in compute_resources:
        # Also check properties for security_groups list
        props_sgs = resource.properties.get("security_groups", [])
        has_sg_prop = bool(props_sgs)
        has_sg_conn = resource.id in connected_compute

        if not has_sg_prop and not has_sg_conn:
            findings.append(ValidationFinding(
                rule_id=RULE_ID,
                severity=Severity.WARNING,
                title="Compute resource has no security group",
                description=(
                    f"Resource '{resource.name}' is not connected to any security group. "
                    "Associate a security group to control network access."
                ),
                resource_id=resource.id,
                resource_name=resource.name,
            ))
    return findings
