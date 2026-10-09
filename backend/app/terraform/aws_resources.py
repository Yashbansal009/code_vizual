"""AWS Terraform resource templates.

Maps provider_type → HCL block generator function.
Each function receives the resource dict and returns an HCL string.
"""
from typing import Any, Dict


def _resource_name(name: str) -> str:
    """Convert a human name to a valid Terraform resource name."""
    return name.lower().replace(" ", "_").replace("-", "_").replace(".", "_")


def aws_vpc(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    cidr = resource.get("properties", {}).get("cidr_block", "10.0.0.0/16")
    return f'''resource "aws_vpc" "{name}" {{
  cidr_block           = "{cidr}"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_subnet(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    cidr = resource.get("properties", {}).get("cidr_block", "10.0.1.0/24")
    az = resource.get("properties", {}).get("availability_zone", f"${{var.aws_region}}a")
    return f'''resource "aws_subnet" "{name}" {{
  vpc_id            = aws_vpc.main.id
  cidr_block        = "{cidr}"
  availability_zone = "{az}"

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_security_group(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    sg_name = name.replace("_", "-")
    return f'''resource "aws_security_group" "{name}" {{
  name        = "{sg_name}"
  description = "Security group for {resource["name"]}"
  vpc_id      = aws_vpc.main.id

  ingress {{
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
    description = "HTTP"
  }}

  ingress {{
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
    description = "HTTPS"
  }}

  egress {{
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
    description = "Allow all outbound"
  }}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_instance(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    instance_type = props.get("instance_type", "t3.medium")
    ami = props.get("ami", "var.ami_id")
    if ami == "var.ami_id":
        ami_value = "var.ami_id"
    else:
        ami_value = f'"{ami}"'
    return f'''resource "aws_instance" "{name}" {{
  ami           = {ami_value}
  instance_type = "{instance_type}"
  subnet_id     = aws_subnet.main.id

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_lb(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    lb_name = name.replace("_", "-")[:32].strip("-")
    tg_name = f"{name.replace('_', '-')[:28].strip('-')}-tg"
    lb_type = resource.get("properties", {}).get("load_balancer_type", "application")
    return f'''resource "aws_lb" "{name}" {{
  name               = "{lb_name}"
  internal           = false
  load_balancer_type = "{lb_type}"
  subnets            = [aws_subnet.main.id]

  enable_deletion_protection = false

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}

resource "aws_lb_target_group" "{name}_tg" {{
  name     = "{tg_name}"
  port     = 80
  protocol = "HTTP"
  vpc_id   = aws_vpc.main.id

  health_check {{
    path                = "/health"
    healthy_threshold   = 2
    unhealthy_threshold = 5
    timeout             = 5
    interval            = 30
  }}
}}

resource "aws_lb_listener" "{name}_http" {{
  load_balancer_arn = aws_lb.{name}.arn
  port              = "80"
  protocol          = "HTTP"

  default_action {{
    type             = "forward"
    target_group_arn = aws_lb_target_group.{name}_tg.arn
  }}
}}'''


def aws_rds_instance(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    rds_id = name.replace("_", "-")[:63].strip("-")
    props = resource.get("properties", {})
    instance_class = props.get("instance_class", "db.t3.medium")
    engine = props.get("engine", "mysql")
    engine_version = props.get("engine_version", "8.0")
    allocated_storage = props.get("allocated_storage", 20)
    return f'''resource "aws_db_instance" "{name}" {{
  identifier        = "{rds_id}"
  engine            = "{engine}"
  engine_version    = "{engine_version}"
  instance_class    = "{instance_class}"
  allocated_storage = {allocated_storage}
  storage_encrypted = true

  db_name  = var.db_name
  username = var.db_username
  password = var.db_password

  backup_retention_period = 7
  skip_final_snapshot     = false
  final_snapshot_identifier = "{rds_id}-final-snapshot"

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_s3_bucket(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    custom_bucket = resource.get("properties", {}).get("bucket") or resource.get("properties", {}).get("bucket_name")
    if custom_bucket:
        sanitized = custom_bucket.lower().replace("_", "-").replace(" ", "-").strip("-")
        bucket_attr = f'bucket = "{sanitized}"'
    else:
        sanitized_prefix = name.replace("_", "-").strip("-")[:25]
        bucket_attr = f'bucket_prefix = "{sanitized_prefix}-${{var.environment}}-"'

    return f'''resource "aws_s3_bucket" "{name}" {{
  {bucket_attr}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}

resource "aws_s3_bucket_versioning" "{name}_versioning" {{
  bucket = aws_s3_bucket.{name}.id
  versioning_configuration {{
    status = "Enabled"
  }}
}}

resource "aws_s3_bucket_public_access_block" "{name}_public_access" {{
  bucket = aws_s3_bucket.{name}.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}}

resource "aws_s3_bucket_server_side_encryption_configuration" "{name}_sse" {{
  bucket = aws_s3_bucket.{name}.id
  rule {{
    apply_server_side_encryption_by_default {{
      sse_algorithm = "AES256"
    }}
  }}
}}'''


def aws_iam_role(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    return f'''resource "aws_iam_role" "{name}" {{
  name = "{name}"

  assume_role_policy = jsonencode({{
    Version = "2012-10-17"
    Statement = [
      {{
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {{
          Service = "ec2.amazonaws.com"
        }}
      }}
    ]
  }})

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}

resource "aws_iam_instance_profile" "{name}_profile" {{
  name = "{name}-profile"
  role = aws_iam_role.{name}.name
}}'''


def aws_autoscaling_group(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    min_size = props.get("min_size", 1)
    max_size = props.get("max_size", 3)
    desired = props.get("desired_capacity", 2)
    instance_type = props.get("instance_type", "t3.medium")
    return f'''resource "aws_launch_template" "{name}_lt" {{
  name_prefix   = "{name}-"
  instance_type = "{instance_type}"
  image_id      = var.ami_id

  tag_specifications {{
    resource_type = "instance"
    tags = {{
      Name        = "{resource["name"]}"
      Environment = var.environment
    }}
  }}
}}

resource "aws_autoscaling_group" "{name}" {{
  name                = "{name}"
  min_size            = {min_size}
  max_size            = {max_size}
  desired_capacity    = {desired}
  vpc_zone_identifier = [aws_subnet.main.id]

  launch_template {{
    id      = aws_launch_template.{name}_lt.id
    version = "$Latest"
  }}

  tag {{
    key                 = "Environment"
    value               = var.environment
    propagate_at_launch = true
  }}

  tag {{
    key                 = "ManagedBy"
    value               = "terraform"
    propagate_at_launch = true
  }}
}}'''


def aws_cloudwatch(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    return f'''resource "aws_cloudwatch_log_group" "{name}" {{
  name              = "/app/{name}"
  retention_in_days = 30

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}

resource "aws_cloudwatch_metric_alarm" "{name}_cpu" {{
  alarm_name          = "{name}-cpu-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/EC2"
  period              = 120
  statistic           = "Average"
  threshold           = 80
  alarm_description   = "CPU utilization above 80%"
}}'''


def aws_internet_gateway(resource: dict) -> str:
    name = _resource_name(resource["name"])
    return f'''resource "aws_internet_gateway" "{name}" {{
  vpc_id = aws_vpc.main.id

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_lambda_function(resource: dict) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    runtime = props.get("runtime", "python3.12")
    handler = props.get("handler", "lambda_function.lambda_handler")
    return f'''resource "aws_lambda_function" "{name}" {{
  function_name = "{name}"
  role          = aws_iam_role.lambda_exec.arn
  runtime       = "{runtime}"
  handler       = "{handler}"
  filename      = "${{path.module}}/lambda/{name}.zip"

  environment {{
    variables = {{
      ENVIRONMENT = var.environment
    }}
  }}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


# Map provider_type -> generator function
RESOURCE_GENERATORS = {
    "aws_vpc": aws_vpc,
    "aws_subnet": aws_subnet,
    "aws_security_group": aws_security_group,
    "aws_instance": aws_instance,
    "aws_lb": aws_lb,
    "aws_rds_instance": aws_rds_instance,
    "aws_db_instance": aws_rds_instance,
    "aws_s3_bucket": aws_s3_bucket,
    "aws_iam_role": aws_iam_role,
    "aws_autoscaling_group": aws_autoscaling_group,
    "aws_cloudwatch": aws_cloudwatch,
    "aws_internet_gateway": aws_internet_gateway,
    "aws_lambda_function": aws_lambda_function,
}

UNSUPPORTED_TYPES: set = set()
