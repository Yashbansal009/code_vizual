"""Rule: PUBLIC_DATABASE — database resources should not be publicly accessible."""
from typing import List
from app.schemas.architecture import ArchitectureSchema
from app.validation.schemas import ValidationFinding, Severity

RULE_ID = "PUBLIC_DATABASE"
DATABASE_TYPES = {"aws_rds_instance", "aws_db_instance"}


def check(architecture: ArchitectureSchema) -> List[ValidationFinding]:
    findings = []
    # Collect all resource IDs that are in a security group or VPC
    # A database is considered public if it has no VPC/subnet connection
    db_resources = [r for r in architecture.resources if r.provider_type in DATABASE_TYPES]
    if not db_resources:
        return findings

    # Check for VPC and subnet resources
    network_ids = {
        r.id for r in architecture.resources
        if r.provider_type in {"aws_vpc", "aws_subnet"}
    }

    # Check connections: db connected to a network resource?
    connected_to_network = set()
    for conn in architecture.connections:
        if conn.to in network_ids or conn.from_ in network_ids:
            connected_to_network.add(conn.from_)
            connected_to_network.add(conn.to)

    for db in db_resources:
        is_public = db.properties.get("publicly_accessible", False)
        has_network = db.id in connected_to_network

        if is_public:
            findings.append(ValidationFinding(
                rule_id=RULE_ID,
                severity=Severity.ERROR,
                title="Database is publicly accessible",
                description=(
                    f"Resource '{db.name}' has 'publicly_accessible' set to true. "
                    "Databases should be placed in private subnets and not be "
                    "directly reachable from the internet."
                ),
                resource_id=db.id,
                resource_name=db.name,
            ))
        elif not has_network:
            findings.append(ValidationFinding(
                rule_id=RULE_ID,
                severity=Severity.WARNING,
                title="Database has no VPC/subnet connection",
                description=(
                    f"Resource '{db.name}' is not connected to any VPC or subnet. "
                    "Ensure the database is placed in a private subnet."
                ),
                resource_id=db.id,
                resource_name=db.name,
            ))
    return findings
