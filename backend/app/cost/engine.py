"""Deterministic cost estimation engine.

Calculates approximate monthly AWS costs based on static pricing data.
The LLM is never the source of truth for pricing.
All results are clearly labeled as estimates.
"""
from collections import defaultdict
from typing import List
from app.schemas.architecture import ArchitectureSchema
from app.cost.schemas import CostEstimate, ResourceCostEstimate
from app.cost import pricing as p


def estimate(architecture: ArchitectureSchema) -> CostEstimate:
    """Calculate per-resource and total monthly cost estimates."""
    region = architecture.region
    resource_estimates: List[ResourceCostEstimate] = []

    seen_ids = set()
    unique_resources = []
    for r in architecture.resources:
        if r.id not in seen_ids:
            seen_ids.add(r.id)
            unique_resources.append(r)

    for resource in unique_resources:
        rtype = resource.provider_type
        props = resource.properties or {}
        cost = 0.0
        category = "other"
        desc = ""

        if rtype == "aws_instance":
            instance_type = props.get("instance_type", "t3.medium")
            ami = str(props.get("ami", "")).lower()
            base_ec2 = p.get_ec2_cost(region, instance_type)
            os_name = p.get_os_display_name(ami)
            multiplier = 1.0
            if "windows" in ami:
                multiplier = 1.4  # Windows Server OS license premium
            elif "rhel" in ami or "sles" in ami:
                multiplier = 1.25  # Commercial Linux license premium
            cost = base_ec2 * multiplier
            category = "compute"
            desc = f"EC2 {instance_type} — On-Demand {os_name}, 730 hrs/month"

        elif rtype == "aws_autoscaling_group":
            instance_type = props.get("instance_type", "t3.medium")
            base_cost = p.get_ec2_cost(region, instance_type)
            cost = base_cost * p.ASG_MULTIPLIER
            category = "compute"
            desc = (
                f"Auto Scaling Group — estimated {p.ASG_MULTIPLIER} x "
                f"{instance_type} instances (~{base_cost:.2f} USD each)"
            )

        elif rtype in ("aws_rds_instance", "aws_db_instance"):
            instance_class = props.get("instance_class", "db.t3.medium")
            storage_gb = float(props.get("allocated_storage", 20))
            multi_az = bool(props.get("multi_az", False))
            cost = p.get_rds_cost(region, instance_class)
            storage_cost = p.get_rds_storage_cost(region, storage_gb, multi_az)
            category = "database"
            desc = (
                f"RDS {instance_class} — On-Demand, 730 hrs/month, "
                f"{storage_gb:.0f} GB general purpose storage"
            )
            if multi_az:
                cost *= 1.9  # Multi-AZ roughly doubles cost
                desc += " (Multi-AZ ~2x)"
            cost += storage_cost

        elif rtype == "aws_s3_bucket":
            storage_gb = float(props.get("storage_gb", p.S3_DEFAULT_GB))
            cost = p.get_s3_cost(region, storage_gb)
            category = "storage"
            desc = f"S3 — {storage_gb:.0f} GB storage ({p.S3_PER_GB.get(region, 0.023):.4f} USD/GB-month)"

        elif rtype == "aws_lb":
            cost = p.get_alb_cost(region)
            category = "network"
            desc = "Application Load Balancer — fixed cost + LCU estimate"

        elif rtype == "aws_vpc":
            cost = p.VPC_MONTHLY
            category = "network"
            desc = "VPC — no charge"

        elif rtype == "aws_subnet":
            cost = 0.0
            category = "network"
            desc = "Subnet — no charge"

        elif rtype in ("aws_internet_gateway",):
            cost = 0.0
            category = "network"
            desc = "Internet Gateway — no charge (data transfer costs apply)"

        elif rtype == "aws_security_group":
            cost = 0.0
            category = "security"
            desc = "Security Group — no charge"

        elif rtype == "aws_iam_role":
            cost = p.IAM_MONTHLY
            category = "identity"
            desc = "IAM Role — no charge"

        elif rtype == "aws_cloudwatch":
            cost = p.get_cloudwatch_cost(region)
            category = "monitoring"
            desc = "CloudWatch — basic metrics and logs estimate"

        else:
            cost = 0.0
            category = "other"
            desc = f"Resource type '{rtype}' — cost not yet estimated"

        resource_estimates.append(ResourceCostEstimate(
            resource_id=resource.id,
            resource_name=resource.name,
            resource_type=rtype,
            category=category,
            monthly_cost_usd=round(cost, 2),
            description=desc,
        ))

    total = sum(r.monthly_cost_usd for r in resource_estimates)

    # Aggregate by category
    categories: dict = defaultdict(float)
    for r in resource_estimates:
        categories[r.category] += r.monthly_cost_usd
    categories = {k: round(v, 2) for k, v in categories.items()}

    return CostEstimate(
        provider=architecture.provider,
        region=region,
        monthly_estimate=round(total, 2),
        resources=resource_estimates,
        categories=categories,
    )
