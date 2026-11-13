"""AWS Terraform resource templates.

Maps provider_type → HCL block generator function.
Each function receives the resource dict and returns an HCL string.
"""
from typing import Any, Dict, Optional
import json
import shlex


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
    props = resource.get("properties", {})
    cidr = props.get("cidr_block") or props.get("cidr", "10.0.3.0/24")

    # AZ handling: always anchor to var.aws_region so the subnet is created
    # in the correct region regardless of what the frontend stored.
    # Accept either a full AZ ("us-east-1a", "ap-south-1b") or just a
    # zone suffix ("a", "b", "c").
    raw_az = str(props.get("availability_zone", "a")).strip()
    if len(raw_az) == 1 and raw_az.isalpha():
        # Already a suffix — e.g. "a"
        az_suffix = raw_az
    else:
        # Full AZ like "us-east-1a" — take the trailing letter only
        az_suffix = raw_az[-1] if raw_az and raw_az[-1].isalpha() else "a"
    az = f"${{var.aws_region}}{az_suffix}"

    map_public = props.get("public", True)
    route_assoc = ""
    if map_public:
        route_assoc = f'''

resource "aws_route_table_association" "{name}_assoc" {{
  subnet_id      = aws_subnet.{name}.id
  route_table_id = aws_route_table.main_rt.id
}}'''

    return f'''resource "aws_subnet" "{name}" {{
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "{cidr}"
  availability_zone       = "{az}"
  map_public_ip_on_launch = {str(map_public).lower()}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}{route_assoc}'''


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
    app_type = str(props.get("app_type") or props.get("deployment_source") or "").lower()
    docker_image = props.get("docker_image") or props.get("container_image")
    git_repo = props.get("git_repo_url") or props.get("git_repo")
    git_branch = str(props.get("git_branch") or "main").strip()
    custom_script = props.get("startup_script") or props.get("user_data")
    app_port = props.get("app_port", 80)
    container_port = props.get("container_port") or props.get("docker_port") or app_port
    env_vars = props.get("env_vars", "")

    # Custom script
    if app_type == "script" and custom_script:
        script = str(custom_script).strip()
        return script if script.startswith("#!") else f"#!/bin/bash\n{script}"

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
set -euxo pipefail
exec > >(tee -a /var/log/app-bootstrap.log) 2>&1

# 1. Install Docker
if command -v dnf &> /dev/null; then
  dnf install -y docker
elif command -v yum &> /dev/null; then
  yum install -y docker
elif command -v apt-get &> /dev/null; then
  apt-get update -y && apt-get install -y docker.io
fi

# 2. Start and enable Docker service
systemctl enable docker
systemctl start docker

# 3. Pull and run application container
docker pull {shlex.quote(str(docker_image))}
docker run -d --name cloud-app --restart unless-stopped -p {app_port}:{container_port}{env_flags} {shlex.quote(str(docker_image))}
"""

    # Git repository deployment
    if git_repo or app_type == "git":
        if not git_repo:
            return ""
        return f"""#!/bin/bash
set -euxo pipefail
exec > >(tee -a /var/log/app-bootstrap.log) 2>&1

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
git clone --depth 1 --branch {shlex.quote(git_branch)} {shlex.quote(str(git_repo))} repo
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
else
  echo "Git deployment requires a Dockerfile or docker-compose.yml." >&2
  exit 1
fi
"""

    if custom_script:
        script = str(custom_script).strip()
        return script if script.startswith("#!") else f"#!/bin/bash\n{script}"

    return ""


AMI_DEFINITIONS = {
    "amazon-linux-2023": {
        "data_source": "amazon_linux_2023",
        "owners": ["amazon"],
        "filter_values": ["al2023-ami-*-x86_64"],
    },
    "amazon-linux-2": {
        "data_source": "amazon_linux_2",
        "owners": ["amazon"],
        "filter_values": ["amzn2-ami-hvm-*-x86_64-gp2"],
    },
    "ubuntu-24.04": {
        "data_source": "ubuntu_24_04",
        "owners": ["099720109477"],
        "filter_values": [
            "ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*",
            "ubuntu/images/hvm-ssd/ubuntu-noble-24.04-amd64-server-*",
        ],
    },
    "ubuntu-22.04": {
        "data_source": "ubuntu_22_04",
        "owners": ["099720109477"],
        "filter_values": ["ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*"],
    },
    "ubuntu-20.04": {
        "data_source": "ubuntu_20_04",
        "owners": ["099720109477"],
        "filter_values": ["ubuntu/images/hvm-ssd/ubuntu-focal-20.04-amd64-server-*"],
    },
    "windows-2025": {
        "data_source": "windows_2025",
        "owners": ["amazon"],
        "filter_values": ["Windows_Server-2025-English-Full-Base-*"],
    },
    "windows-2022": {
        "data_source": "windows_2022",
        "owners": ["amazon"],
        "filter_values": ["Windows_Server-2022-English-Full-Base-*"],
    },
    "windows-2019": {
        "data_source": "windows_2019",
        "owners": ["amazon"],
        "filter_values": ["Windows_Server-2019-English-Full-Base-*"],
    },
    "rhel-9": {
        "data_source": "rhel_9",
        "owners": ["309956199498"],
        "filter_values": ["RHEL-9.*_HVM-*-x86_64-*"],
    },
    "rhel-8": {
        "data_source": "rhel_8",
        "owners": ["309956199498"],
        "filter_values": ["RHEL-8.*_HVM-*-x86_64-*"],
    },
    "debian-12": {
        "data_source": "debian_12",
        "owners": ["136693071363"],
        "filter_values": ["debian-12-amd64-*"],
    },
    "debian-11": {
        "data_source": "debian_11",
        "owners": ["136693071363"],
        "filter_values": ["debian-11-amd64-*"],
    },
    "sles-15": {
        "data_source": "sles_15",
        "owners": ["013907871322"],
        "filter_values": ["suse-sles-15-sp*-v*-x86_64*"],
    },
    "macos-15": {
        "data_source": "macos_15",
        "owners": ["amazon"],
        "filter_values": ["amzn-ec2-macos-15.*-x86_64*"],
    },
    "macos-14": {
        "data_source": "macos_14",
        "owners": ["amazon"],
        "filter_values": ["amzn-ec2-macos-14.*-x86_64*"],
    },
}

AMI_ALIASES = {
    "amazon-linux": "amazon-linux-2023",
    "amazon-linux-2022": "amazon-linux-2023",
    "ubuntu": "ubuntu-24.04",
    "windows": "windows-2022",
    "rhel": "rhel-9",
    "debian": "debian-12",
    "suse": "sles-15",
    "macos": "macos-14",
}


def resolve_ami_key(ami: str = "") -> str:
    if not ami:
        return "amazon-linux-2023"
    cleaned = str(ami).strip().lower()
    if cleaned in AMI_DEFINITIONS:
        return cleaned
    if cleaned in AMI_ALIASES:
        return AMI_ALIASES[cleaned]
    return "amazon-linux-2023"


def aws_instance(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    instance_type = props.get("instance_type", "t3.medium")
    ami = str(props.get("ami", "")).strip()

    if ami and ami.startswith("ami-"):
        ami_value = f'"{ami}"'
    else:
        resolved_key = resolve_ami_key(ami)
        ds_name = AMI_DEFINITIONS.get(resolved_key, {}).get("data_source", "amazon_linux_2023")
        ami_value = f"data.aws_ami.{ds_name}.id"

    user_data_script = _generate_ec2_user_data(props)
    user_data_block = ""
    user_data_replace_block = ""
    if user_data_script:
        user_data_block = f"""
  user_data = <<-EOF
{user_data_script.rstrip()}
  EOF"""
        # Re-run bootstrap when the image or startup script changes on redeploy.
        user_data_replace_block = "\n  user_data_replace_on_change = true"

    # Use custom SG if specified in props, otherwise use the auto-provisioned ec2_sg
    custom_sg = props.get("security_group_id") or props.get("vpc_security_group_ids")
    if custom_sg:
        sg_line = f'\n  vpc_security_group_ids = [{custom_sg}]'
    else:
        sg_line = '\n  vpc_security_group_ids = [aws_security_group.ec2_sg.id]'

    return f'''resource "aws_instance" "{name}" {{
  ami                    = {ami_value}
  instance_type          = "{instance_type}"
  subnet_id              = aws_subnet.main.id{sg_line}{user_data_block}{user_data_replace_block}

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

    # HTTPS listeners require an ACM certificate ARN which a fresh deploy won't
    # have. Downgrade to HTTP so `terraform apply` succeeds out of the box.
    # Users can manually add a certificate and update the listener afterward.
    raw_protocol = props.get("protocol", "HTTPS" if port == 443 else "HTTP")
    certificate_arn = props.get("certificate_arn", "")
    if (raw_protocol.upper() == "HTTPS" and not certificate_arn) or (raw_protocol.upper() == "HTTP" and port == 443):
        protocol = "HTTP"
        port = 80
    else:
        protocol = raw_protocol.upper()

    target_protocol = str(props.get("target_protocol") or "HTTP").upper()
    if target_protocol not in {"HTTP", "HTTPS"}:
        target_protocol = "HTTP"
    try:
        default_target_port = 443 if target_protocol == "HTTPS" else 80
        tg_port = int(props.get("target_port") or default_target_port)
    except (TypeError, ValueError):
        tg_port = 80
    if not 1 <= tg_port <= 65535:
        tg_port = 80
    health_check_path = str(props.get("health_check_path") or "/").strip()
    if not health_check_path.startswith("/") or "\n" in health_check_path or "\r" in health_check_path:
        health_check_path = "/"
    health_check_path_hcl = json.dumps(health_check_path)

    # Certificate block — only added when we actually have HTTPS + a cert ARN
    cert_block = ""
    if protocol == "HTTPS" and certificate_arn:
        cert_block = f'\n  certificate_arn   = "{certificate_arn}"'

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
  port     = {tg_port}
  protocol = "{target_protocol}"
  vpc_id   = aws_vpc.main.id

  health_check {{
    path                = {health_check_path_hcl}
    port                = "traffic-port"
    healthy_threshold   = 2
    unhealthy_threshold = 5
    timeout             = 5
    interval            = 30
    matcher             = "200-399"
  }}
}}

resource "aws_lb_listener" "{name}_listener" {{
  load_balancer_arn = aws_lb.{name}.arn
  port              = "{port}"
  protocol          = "{protocol}"{cert_block}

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
    generic_names = {"s3-bucket", "s3", "my-bucket", "bucket", "test-bucket", "my-s3-bucket"}
    if custom_bucket and str(custom_bucket).lower().strip() not in generic_names:
        sanitized = str(custom_bucket).lower().replace("_", "-").replace(" ", "-").strip("-")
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
  force_destroy = true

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
    ami = str(props.get("ami", "")).strip()
    if ami.startswith("ami-"):
        ami_value = f'"{ami}"'
    else:
        ami_key = resolve_ami_key(ami)
        ami_source = AMI_DEFINITIONS.get(ami_key, {}).get("data_source", "amazon_linux_2023")
        ami_value = f"data.aws_ami.{ami_source}.id"

    user_data_script = _generate_ec2_user_data(props)
    user_data_block = ""
    instance_refresh_block = ""
    if user_data_script:
        user_data_block = f"""
  user_data     = base64encode(<<-EOF
{user_data_script.rstrip()}
  EOF)"""
        instance_refresh_block = """
  instance_refresh {
    strategy = "Rolling"
    preferences {
      min_healthy_percentage = 50
    }
  }"""

    return f'''resource "aws_launch_template" "{name}_lt" {{
  name_prefix   = "{name}-"
  instance_type = "{instance_type}"
  image_id      = {ami_value}
  vpc_security_group_ids = [aws_security_group.ec2_sg.id]{user_data_block}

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
    version = aws_launch_template.{name}_lt.latest_version
  }}
{instance_refresh_block}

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


def aws_dynamodb_table(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    hash_key = props.get("hash_key", "id")
    hash_key_type = props.get("hash_key_type", "S")
    billing_mode = props.get("billing_mode", "PAY_PER_REQUEST")
    return f'''resource "aws_dynamodb_table" "{name}" {{
  name         = "{name}"
  billing_mode = "{billing_mode}"
  hash_key     = "{hash_key}"

  attribute {{
    name = "{hash_key}"
    type = "{hash_key_type}"
  }}

  point_in_time_recovery {{
    enabled = true
  }}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_elasticache_cluster(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    engine = props.get("engine", "redis")
    node_type = props.get("node_type", "cache.t3.micro")
    num_nodes = props.get("num_cache_nodes", 1)
    port = props.get("port", 6379 if engine == "redis" else 11211)
    return f'''resource "aws_elasticache_cluster" "{name}" {{
  cluster_id      = "{name[:50]}"
  engine          = "{engine}"
  node_type       = "{node_type}"
  num_cache_nodes = {num_nodes}
  port            = {port}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_sqs_queue(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    is_fifo = bool(props.get("fifo_queue"))
    queue_name = f"{name}.fifo" if is_fifo and not name.endswith(".fifo") else name
    vis = props.get("visibility_timeout", 30)
    ret = props.get("message_retention", 345600)
    return f'''resource "aws_sqs_queue" "{name}" {{
  name                       = "{queue_name}"
  fifo_queue                 = {"true" if is_fifo else "false"}
  visibility_timeout_seconds = {vis}
  message_retention_seconds  = {ret}
  sqs_managed_sse_enabled    = true

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_sns_topic(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    is_fifo = bool(props.get("fifo_topic"))
    topic_name = f"{name}.fifo" if is_fifo and not name.endswith(".fifo") else name
    return f'''resource "aws_sns_topic" "{name}" {{
  name       = "{topic_name}"
  fifo_topic = {"true" if is_fifo else "false"}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_apigatewayv2_api(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    proto = props.get("protocol_type", "HTTP")
    return f'''resource "aws_apigatewayv2_api" "{name}" {{
  name          = "{name}"
  protocol_type = "{proto}"

  cors_configuration {{
    allow_headers = ["*"]
    allow_methods = ["*"]
    allow_origins = ["*"]
  }}

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_nat_gateway(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    conn_type = props.get("connectivity_type", "public")
    return f'''resource "aws_eip" "{name}_eip" {{
  domain = "vpc"

  tags = {{
    Name        = "{resource["name"]}-eip"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}

resource "aws_nat_gateway" "{name}" {{
  allocation_id     = aws_eip.{name}_eip.id
  subnet_id         = aws_subnet.main.id
  connectivity_type = "{conn_type}"

  tags = {{
    Name        = "{resource["name"]}"
    Environment = var.environment
    ManagedBy   = "terraform"
  }}
}}'''


def aws_cloudfront_distribution(resource: Dict[str, Any]) -> str:
    name = _resource_name(resource["name"])
    props = resource.get("properties", {})
    price_class = props.get("price_class", "PriceClass_100")
    return f'''resource "aws_cloudfront_distribution" "{name}" {{
  enabled         = true
  is_ipv6_enabled = true
  price_class     = "{price_class}"

  default_cache_behavior {{
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    viewer_protocol_policy = "redirect-to-https"
    target_origin_id       = "default-origin"

    forwarded_values {{
      query_string = false
      cookies {{
        forward = "none"
      }}
    }}
  }}

  origin {{
    domain_name = "example.com"
    origin_id   = "default-origin"

    custom_origin_config {{
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }}
  }}

  restrictions {{
    geo_restriction {{
      restriction_type = "none"
    }}
  }}

  viewer_certificate {{
    cloudfront_default_certificate = true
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
    "aws_dynamodb_table": aws_dynamodb_table,
    "aws_elasticache_cluster": aws_elasticache_cluster,
    "aws_sqs_queue": aws_sqs_queue,
    "aws_sns_topic": aws_sns_topic,
    "aws_apigatewayv2_api": aws_apigatewayv2_api,
    "aws_nat_gateway": aws_nat_gateway,
    "aws_cloudfront_distribution": aws_cloudfront_distribution,
}

UNSUPPORTED_TYPES: set = set()
