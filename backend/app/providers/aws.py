from typing import Dict, List


class AWSProvider:
    """Provider abstraction for AWS resources."""

    name = "aws"
    regions = [
        "ap-south-1",
        "us-east-1",
        "us-east-2",
        "us-west-1",
        "us-west-2",
        "eu-west-1",
        "eu-west-2",
        "eu-west-3",
        "eu-central-1",
        "eu-north-1",
        "ap-southeast-1",
        "ap-southeast-2",
        "ap-northeast-1",
        "ap-northeast-2",
        "ap-northeast-3",
        "sa-east-1",
        "ca-central-1",
        "me-south-1",
        "af-south-1",
    ]

    resource_types = {
        # All valid `type` values the frontend can send
        "networking":    ["aws_vpc", "aws_subnet", "aws_internet_gateway", "aws_nat_gateway",
                          "aws_route53_zone", "aws_cloudfront_distribution", "aws_apigatewayv2_api"],
        "network":       ["aws_vpc", "aws_subnet", "aws_internet_gateway", "aws_nat_gateway"],
        "compute":       ["aws_instance", "aws_lambda_function", "aws_autoscaling_group",
                          "aws_ecs_service", "aws_eks_cluster", "aws_ecr_repository",
                          "aws_sqs_queue", "aws_sns_topic", "aws_kinesis_stream"],
        "load_balancer": ["aws_lb"],
        "database":      ["aws_rds_instance", "aws_db_instance", "aws_dynamodb_table",
                          "aws_elasticache_cluster", "aws_opensearch_domain"],
        "storage":       ["aws_s3_bucket"],
        "security":      ["aws_security_group", "aws_iam_role", "aws_cognito_user_pool",
                          "aws_secretsmanager_secret", "aws_wafv2_web_acl",
                          "aws_cloudwatch_metric_alarm"],
        "identity":      ["aws_iam_role"],
        "monitoring":    ["aws_cloudwatch", "aws_cloudwatch_metric_alarm"],
        "scaling":       ["aws_autoscaling_group"],
    }

    @classmethod
    def get_default_region(cls) -> str:
        return cls.regions[0]

    @classmethod
    def get_resource_types(cls) -> Dict[str, List[str]]:
        return cls.resource_types
