"""AWS Terraform resource templates.

Maps provider_type → HCL block generator function.
Each function receives the resource dict and returns an HCL string.
"""
from typing import Any, Dict, Optional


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


def _generate_ec2_user_data(props: Dict[str, Any]) -> str:
    """Generate user_data bash script to automatically deploy an application on EC2."""
    app_type = props.get("app_type", "")
    docker_image = props.get("docker_image") or props.get("container_image")
    git_repo = props.get("git_repo")
    custom_script = props.get("user_data")
    app_port = props.get("app_port", 80)
    container_port = props.get("container_port", app_port)
    env_vars = props.get("env_vars", "")

    # Custom script
    if app_type == "script" and custom_script:
        return custom_script.strip()

    # Docker container deployment
    if docker_image or app_type == "docker":
        if not docker_image:
            return ""
        env_flags = ""
        if isinstance(env_vars, str) and env_vars.strip():
            for pair in env_vars.split(","):
                if "=" in pair:
                    k, v = pair.split("=", 1)
                    env_flags += f" -e {k.strip()}={v.strip()}"
        elif isinstance(env_vars, dict):
            for k, v in env_vars.items():
                env_flags += f" -e {k}={v}"

        return f"""#!/bin/bash
set -ex

# 1. Update packages and install Docker
if command -v dnf &> /dev/null; then
  dnf update -y && dnf install -y docker
elif command -v yum &> /dev/null; then
  yum update -y && yum install -y docker
elif command -v apt-get &> /dev/null; then
  apt-get update -y && apt-get install -y docker.io
fi

# 2. Start and enable Docker service
systemctl enable docker
systemctl start docker

# 3. Pull and run application container
docker run -d --name cloud-app --restart unless-stopped -p {app_port}:{container_port}{env_flags} {docker_image}
"""

    # Git repository deployment
    if git_repo or app_type == "git":
        if not git_repo:
            return ""
        return f"""#!/bin/bash
set -ex

# 1. Install Git and Docker
if command -v dnf &> /dev/null; then
  dnf update -y && dnf install -y git docker
elif command -v yum &> /dev/null; then
  yum update -y && yum install -y git docker
elif command -v apt-get &> /dev/null; then
  apt-get update -y && apt-get install -y docker.io git
fi

# 2. Start and enable Docker
systemctl enable docker
systemctl start docker

# 3. Clone application repository
mkdir -p /opt/app && cd /opt/app
git clone {git_repo} repo
cd repo

# 4. Build and start application container
if [ -f Dockerfile ]; then
  docker build -t cloud-app .
  docker run -d --name cloud-app --restart unless-stopped -p {app_port}:{container_port} cloud-app
elif [ -f docker-compose.yml ] || [ -f docker-compose.yaml ]; then
  if command -v docker-compose &> /dev/null; then
    docker-compose up -d
  else
    docker compose up -d
  fi
fi
"""

    if custom_script:
        return custom_script.strip()

    return ""


def aws_instance(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    instance_type = props.get("instance_type", "t3.medium")
    ami = props.get("ami", "")
    if not ami or ami == "var.ami_id" or "ami-0c55b159cbfafe1f0" in ami:
        ami_value = "data.aws_ami.amazon_linux.id"
    else:
        ami_value = f'"{ami}"'

    user_data_script = _generate_ec2_user_data(props)
    user_data_block = ""
    if user_data_script:
        user_data_block = f"""
  user_data = <<-EOF
{user_data_script.rstrip()}
  EOF"""

    # Use custom SG if specified in props, otherwise use the auto-provisioned ec2_sg
    custom_sg = props.get("security_group_id") or props.get("vpc_security_group_ids")
    if custom_sg:
        sg_line = f'\n  vpc_security_group_ids = [{custom_sg}]'
    else:
        sg_line = '\n  vpc_security_group_ids = [aws_security_group.ec2_sg.id]'

    return f'''resource "aws_instance" "{name}" {{
  ami                    = {ami_value}
  instance_type          = "{instance_type}"
  subnet_id              = aws_subnet.main.id{sg_line}{user_data_block}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_lb(resource: Dict[str, Any], arch_id: Optional[int] = None) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    custom_name = props.get("name") or props.get("load_balancer_name")
    if custom_name:
        sanitized = custom_name.lower().replace("_", "-").replace(" ", "-").strip("-")[:32]
        lb_attr = f'name               = "{sanitized}"'
    else:
        lb_attr = 'name_prefix        = "app-lb"'

    custom_tg = props.get("target_group_name")
    if custom_tg:
        sanitized_tg = custom_tg.lower().replace("_", "-").replace(" ", "-").strip("-")[:32]
        tg_attr = f'name     = "{sanitized_tg}"'
    else:
        tg_attr = 'name_prefix = "app-tg"'

    lb_type = props.get("load_balancer_type", "application")
    try:
        port = int(props.get("port", 80))
    except (ValueError, TypeError):
        port = 80
    protocol = props.get("protocol", "HTTPS" if port == 443 else "HTTP")
    health_check_path = props.get("health_check_path", "/health")

    return f'''resource "aws_lb" "{name}" {{
  {lb_attr}
  internal           = false
  load_balancer_type = "{lb_type}"
  security_groups    = [aws_security_group.lb_sg.id]
  subnets            = [aws_subnet.main.id, aws_subnet.subnet_b.id]

  enable_deletion_protection = false

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}

resource "aws_lb_target_group" "{name}_tg" {{
  {tg_attr}
  port     = {port}
  protocol = "{protocol}"
  vpc_id   = aws_vpc.main.id

  health_check {{
    path                = "{health_check_path}"
    healthy_threshold   = 2
    unhealthy_threshold = 5
    timeout             = 5
    interval            = 30
  }}
}}

resource "aws_lb_listener" "{name}_listener" {{
  load_balancer_arn = aws_lb.{name}.arn
  port              = "{port}"
  protocol          = "{protocol}"

  default_action {{
    type             = "forward"
    target_group_arn = aws_lb_target_group.{name}_tg.arn
  }}
}}'''


def aws_rds_instance(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    rds_id = name.replace("_", "-")[:63].strip("-")
    props = resource.get("properties", {})
    engine = props.get("engine", "postgres")
    
    # Version normalization:
    # AWS RDS regularly deprecates older minor PostgreSQL releases (e.g., 16.1 is no longer supported for new instances).
    # Specifying major version "16" instructs AWS to automatically select the latest supported, secure minor version
    # (e.g., 16.3 / 16.4 / 16.6) in the user's specific region.
    raw_version = str(props.get("engine_version") or "").strip()
    if engine.lower() in ("postgres", "postgresql"):
        if not raw_version or raw_version in ("16.1", "16.0", "16") or raw_version.startswith("16."):
            engine_version = "16"
        else:
            engine_version = raw_version
    else:
        engine_version = raw_version or "8.0"
    
    # Enforce Free Tier eligible instance class.
    # db.t3.medium and other medium/large tiers trigger FreeTierRestrictionError on AWS free accounts.
    # Note: PostgreSQL 13+ does not support db.t2.micro, so db.t3.micro is required.
    raw_class = str(props.get("instance_class", "db.t3.micro")).lower()
    if any(size in raw_class for size in ["medium", "large", "xlarge", "2xlarge", "4xlarge"]):
        instance_class = "db.t3.micro"
    elif raw_class == "db.t2.micro" and engine == "postgres":
        instance_class = "db.t3.micro"
    elif not raw_class or "micro" not in raw_class:
        instance_class = "db.t3.micro"
    else:
        instance_class = raw_class

    try:
        allocated_storage = min(int(props.get("allocated_storage", 20)), 20)
    except (ValueError, TypeError):
        allocated_storage = 20

    custom_id = props.get("identifier") or props.get("db_instance_identifier")
    if custom_id:
        sanitized_id = custom_id.lower().replace("_", "-").replace(" ", "-").strip("-")[:63]
        id_attr = f'identifier        = "{sanitized_id}"'
    else:
        id_attr = 'identifier_prefix = "rds-db-"'

    return f'''resource "aws_db_instance" "{name}" {{
  {id_attr}
  engine            = "{engine}"
  engine_version    = "{engine_version}"
  instance_class    = "{instance_class}"
  allocated_storage = {allocated_storage}
  storage_type      = "gp2"
  storage_encrypted = false
  db_subnet_group_name = aws_db_subnet_group.rds_subnet_group.name

  multi_az                    = false
  apply_immediately           = true
  auto_minor_version_upgrade  = true
  monitoring_interval         = 0
  performance_insights_enabled = false
  deletion_protection         = false

  db_name  = var.db_name
  username = var.db_username
  password = var.db_password

  backup_retention_period = 0
  skip_final_snapshot     = true

  lifecycle {{
    ignore_changes = [
      engine_version,
    ]
  }}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_s3_bucket(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    custom_bucket = props.get("bucket") or props.get("bucket_name")
    if custom_bucket:
        sanitized = custom_bucket.lower().replace("_", "-").replace(" ", "-").strip("-")
        bucket_attr = f'bucket = "{sanitized}"'
    else:
        sanitized_prefix = name.replace("_", "-").strip("-")[:25]
        bucket_attr = f'bucket_prefix = "{sanitized_prefix}-${{var.environment}}-"'

    is_website = bool(props.get("website_hosting") or props.get("deploy_frontend"))
    index_doc = props.get("index_document", "index.html")

    website_blocks = ""
    if is_website:
        website_blocks = f'''

resource "aws_s3_bucket_website_configuration" "{name}_website" {{
  bucket = aws_s3_bucket.{name}.id

  index_document {{
    suffix = "{index_doc}"
  }}

  error_document {{
    key = "{index_doc}"
  }}
}}

resource "aws_s3_bucket_policy" "{name}_website_policy" {{
  bucket = aws_s3_bucket.{name}.id

  policy = jsonencode({{
    Version = "2012-10-17"
    Statement = [
      {{
        Sid       = "PublicReadGetObject"
        Effect    = "Allow"
        Principal = "*"
        Action    = "s3:GetObject"
        Resource  = "${{aws_s3_bucket.{name}.arn}}/*"
      }}
    ]
  }})
}}'''

    pab_block = f'''
resource "aws_s3_bucket_public_access_block" "{name}_public_access" {{
  bucket = aws_s3_bucket.{name}.id

  block_public_acls       = {"false" if is_website else "true"}
  block_public_policy     = {"false" if is_website else "true"}
  ignore_public_acls      = {"false" if is_website else "true"}
  restrict_public_buckets = {"false" if is_website else "true"}
}}'''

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
{pab_block}

resource "aws_s3_bucket_server_side_encryption_configuration" "{name}_sse" {{
  bucket = aws_s3_bucket.{name}.id
  rule {{
    apply_server_side_encryption_by_default {{
      sse_algorithm = "AES256"
    }}
  }}
}}{website_blocks}'''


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

    user_data_script = _generate_ec2_user_data(props)
    user_data_block = ""
    if user_data_script:
        user_data_block = f"""
  user_data     = base64encode(<<-EOF
{user_data_script.rstrip()}
  EOF)"""

    return f'''resource "aws_launch_template" "{name}_lt" {{
  name_prefix   = "{name}-"
  instance_type = "{instance_type}"
  image_id      = var.ami_id{user_data_block}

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
    memory_size = props.get("memory_size", 128)
    image_uri = props.get("image_uri") or props.get("docker_image") or props.get("container_image")
    enable_url = bool(props.get("enable_function_url") or props.get("deploy_app") or props.get("public_url"))

    if image_uri:
        package_config = f'package_type  = "Image"\n  image_uri     = "{image_uri}"'
    else:
        package_config = f'filename      = "${{path.module}}/lambda/{name}.zip"\n  runtime       = "{runtime}"\n  handler       = "{handler}"'

    url_block = ""
    if enable_url:
        url_block = f'''

resource "aws_lambda_function_url" "{name}_url" {{
  function_name      = aws_lambda_function.{name}.function_name
  authorization_type = "NONE"

  cors {{
    allow_origins = ["*"]
    allow_methods = ["*"]
  }}
}}'''

    return f'''resource "aws_lambda_function" "{name}" {{
  function_name = "{name}"
  role          = aws_iam_role.lambda_exec.arn
  memory_size   = {memory_size}
  {package_config}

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
}}{url_block}'''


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
