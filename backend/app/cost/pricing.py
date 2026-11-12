"""Static AWS pricing data — approximate monthly costs in USD.

Source: AWS public price list files (ap-south-1 / us-east-1 / eu-west-1).
These are ESTIMATES only. Actual prices vary. Last verified: 2026-11-12.

Structure: pricing[provider][region][resource_type][instance_type] = monthly_usd
"""

# EC2 monthly cost (730 hrs/month, On-Demand Linux)
EC2_PRICING = {
    "ap-south-1": {
        "t2.micro":   8.47,
        "t3.micro":   8.76,
        "t3.small":  17.52,
        "t3.medium": 35.04,
        "t3.large":  70.08,
        "m5.large":  87.60,
        "m5.xlarge": 175.20,
    },
    "us-east-1": {
        "t2.micro":   8.47,
        "t3.micro":   7.59,
        "t3.small":  15.18,
        "t3.medium": 30.37,
        "t3.large":  60.74,
        "m5.large":  70.08,
        "m5.xlarge": 140.16,
    },
    "eu-west-1": {
        "t2.micro":   9.50,
        "t3.micro":   9.20,
        "t3.small":  18.40,
        "t3.medium": 36.80,
        "t3.large":  73.60,
        "m5.large":  87.60,
        "m5.xlarge": 175.20,
    },
}
EC2_DEFAULT = 30.37  # us-east-1 t3.medium fallback

# RDS PostgreSQL monthly cost (730 hrs/month, Single-AZ, On-Demand)
RDS_PRICING = {
    "ap-south-1": {
        "db.t3.micro":   18.98,
        "db.t3.small":   38.69,
        "db.t3.medium":  77.38,
        "db.t3.large":  154.76,
        "db.m5.large":  184.69,
        "db.r6g.large": 186.88,
    },
    "us-east-1": {
        "db.t3.micro":   13.14,
        "db.t3.small":   26.28,
        "db.t3.medium":  52.56,
        "db.t3.large":  105.85,
        "db.m5.large":  129.94,
        "db.r6g.large": 164.25,
    },
    "eu-west-1": {
        "db.t3.micro":   14.60,
        "db.t3.small":   28.47,
        "db.t3.medium":  56.94,
        "db.t3.large":  113.88,
        "db.m5.large":  143.81,
        "db.r6g.large": 183.96,
    },
}
RDS_DEFAULT = 52.56

# RDS general purpose storage per GB-month for the listed regions.
RDS_STORAGE_PER_GB = {
    "ap-south-1": 0.131,
    "us-east-1": 0.115,
    "eu-west-1": 0.127,
}

# S3 — per GB-month (first 50 TB)
S3_PER_GB = {
    "ap-south-1": 0.025,
    "us-east-1":  0.023,
    "eu-west-1":  0.023,
}
S3_DEFAULT_GB = 50  # assume 50 GB

# ALB — fixed + per LCU
ALB_MONTHLY = {
    "ap-south-1": 18.00,
    "us-east-1":  18.00,
    "eu-west-1":  20.00,
}
ALB_DEFAULT = 18.00

# VPC — free, but NAT Gateway if present
VPC_MONTHLY = 0.0
NAT_GATEWAY_MONTHLY = {
    "ap-south-1": 45.00,
    "us-east-1":  32.40,
    "eu-west-1":  36.00,
}
NAT_DEFAULT = 45.00

# IAM — free
IAM_MONTHLY = 0.0

# CloudWatch — approximate basic monitoring
CLOUDWATCH_MONTHLY = {
    "ap-south-1": 5.00,
    "us-east-1":  3.00,
    "eu-west-1":  3.50,
}
CLOUDWATCH_DEFAULT = 5.00

# ASG — charged per underlying EC2 instances (we estimate 2 instances)
ASG_MULTIPLIER = 2  # estimate 2 instances average


def get_ec2_cost(region: str, instance_type: str) -> float:
    return EC2_PRICING.get(region, {}).get(instance_type, EC2_DEFAULT)


def get_rds_cost(region: str, instance_class: str) -> float:
    return RDS_PRICING.get(region, {}).get(instance_class, RDS_DEFAULT)


def get_rds_storage_cost(region: str, storage_gb: float, multi_az: bool = False) -> float:
    rate = RDS_STORAGE_PER_GB.get(region, RDS_STORAGE_PER_GB["us-east-1"])
    return rate * storage_gb * (2 if multi_az else 1)


def get_s3_cost(region: str, storage_gb: float = S3_DEFAULT_GB) -> float:
    rate = S3_PER_GB.get(region, 0.023)
    return rate * storage_gb


def get_alb_cost(region: str) -> float:
    return ALB_MONTHLY.get(region, ALB_DEFAULT)


def get_cloudwatch_cost(region: str) -> float:
    return CLOUDWATCH_MONTHLY.get(region, CLOUDWATCH_DEFAULT)


OS_DISPLAY_NAMES = {
    "amazon-linux-2023": "Amazon Linux 2023",
    "amazon-linux-2": "Amazon Linux 2",
    "ubuntu-24.04": "Ubuntu 24.04 LTS",
    "ubuntu-22.04": "Ubuntu 22.04 LTS",
    "ubuntu-20.04": "Ubuntu 20.04 LTS",
    "windows-2025": "Windows Server 2025",
    "windows-2022": "Windows Server 2022",
    "windows-2019": "Windows Server 2019",
    "rhel-9": "Red Hat Enterprise Linux 9",
    "rhel-8": "Red Hat Enterprise Linux 8",
    "debian-12": "Debian 12",
    "debian-11": "Debian 11",
    "sles-15": "SUSE Linux Enterprise Server 15",
    "macos-15": "macOS 15",
    "macos-14": "macOS 14",
}


def get_os_display_name(ami: str = "") -> str:
    if not ami:
        return "Linux"
    cleaned = ami.lower().strip()
    if cleaned in OS_DISPLAY_NAMES:
        return OS_DISPLAY_NAMES[cleaned]
    if "windows" in cleaned:
        return "Windows Server"
    if "ubuntu" in cleaned:
        return "Ubuntu Linux"
    if "rhel" in cleaned or "redhat" in cleaned:
        return "RHEL"
    if "debian" in cleaned:
        return "Debian Linux"
    if "sles" in cleaned or "suse" in cleaned:
        return "SUSE Linux"
    if "macos" in cleaned or "mac" in cleaned:
        return "macOS"
    return "Linux"
