from typing import Dict, List


class AWSProvider:
    """Provider abstraction for AWS resources used in Phase 1."""

    name = "aws"
    regions = ["ap-south-1", "us-east-1", "eu-west-1"]

    resource_types = {
        "network": ["aws_vpc", "aws_subnet", "aws_internet_gateway"],
        "compute": ["aws_instance", "aws_lambda_function"],
        "security": ["aws_security_group"],
        "load_balancer": ["aws_lb"],
        "database": ["aws_rds_instance"],
        "storage": ["aws_s3_bucket"],
        "identity": ["aws_iam_role"],
        "monitoring": ["aws_cloudwatch"],
        "scaling": ["aws_autoscaling_group"],
    }

    @classmethod
    def get_default_region(cls) -> str:
        return cls.regions[0]

    @classmethod
    def get_resource_types(cls) -> Dict[str, List[str]]:
        return cls.resource_types
