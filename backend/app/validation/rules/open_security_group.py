"""Rule: OPEN_SECURITY_GROUP — security groups should not be fully open to the internet."""
from typing import List
from app.schemas.architecture import ArchitectureSchema
from app.validation.schemas import ValidationFinding, Severity

RULE_ID = "OPEN_SECURITY_GROUP"
SG_TYPES = {"aws_security_group"}
OPEN_CIDRS = {"0.0.0.0/0", "::/0"}


def check(architecture: ArchitectureSchema) -> List[ValidationFinding]:
    findings = []
    sgs = [r for r in architecture.resources if r.provider_type in SG_TYPES]
    for sg in sgs:
        ingress_rules = sg.properties.get("ingress", [])
        if not isinstance(ingress_rules, list):
            ingress_rules = []

        for rule in ingress_rules:
            cidr_blocks = rule.get("cidr_blocks", [])
            if not isinstance(cidr_blocks, list):
                cidr_blocks = [cidr_blocks]
            from_port = rule.get("from_port", 0)
            to_port = rule.get("to_port", 65535)
            protocol = rule.get("protocol", "-1")

            # Fully open: any CIDR, any port (0-65535 or -1 protocol)
            is_open_cidr = any(c in OPEN_CIDRS for c in cidr_blocks)
            is_all_ports = (
                protocol == "-1" or
                (isinstance(from_port, int) and isinstance(to_port, int)
                 and from_port == 0 and to_port == 65535)
            )

            if is_open_cidr and is_all_ports:
                findings.append(ValidationFinding(
                    rule_id=RULE_ID,
                    severity=Severity.ERROR,
                    title="Security group is fully open to the internet",
                    description=(
                        f"Resource '{sg.name}' has an ingress rule allowing all traffic "
                        f"from {cidr_blocks}. This is a critical security risk. "
                        "Restrict inbound rules to specific ports and CIDR ranges."
                    ),
                    resource_id=sg.id,
                    resource_name=sg.name,
                ))
            elif is_open_cidr:
                findings.append(ValidationFinding(
                    rule_id=RULE_ID,
                    severity=Severity.WARNING,
                    title="Security group allows internet access on specific port",
                    description=(
                        f"Resource '{sg.name}' allows ingress from the internet "
                        f"(port {from_port}-{to_port}). "
                        "Verify this is intentional and restrict further if possible."
                    ),
                    resource_id=sg.id,
                    resource_name=sg.name,
                ))
    return findings
