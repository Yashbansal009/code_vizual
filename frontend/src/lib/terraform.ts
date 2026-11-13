import type { ResourceNode, Connection } from '@/types';

function sanitizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

export interface TerraformBundle {
  main: string;
  variables: string;
  outputs: string;
  providers: string;
  versions: string;
  allFiles: Record<string, string>;
}

export interface AmiDefinition {
  dataSource: string;
  owners: string[];
  filterValues: string[];
}

export const AMI_CONFIGS: Record<string, AmiDefinition> = {
  'amazon-linux-2023': {
    dataSource: 'amazon_linux_2023',
    owners: ['amazon'],
    filterValues: ['al2023-ami-*-x86_64'],
  },
  'amazon-linux-2': {
    dataSource: 'amazon_linux_2',
    owners: ['amazon'],
    filterValues: ['amzn2-ami-hvm-*-x86_64-gp2'],
  },
  'ubuntu-24.04': {
    dataSource: 'ubuntu_24_04',
    owners: ['099720109477'],
    filterValues: ['ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*', 'ubuntu/images/hvm-ssd/ubuntu-noble-24.04-amd64-server-*'],
  },
  'ubuntu-22.04': {
    dataSource: 'ubuntu_22_04',
    owners: ['099720109477'],
    filterValues: ['ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*'],
  },
  'ubuntu-20.04': {
    dataSource: 'ubuntu_20_04',
    owners: ['099720109477'],
    filterValues: ['ubuntu/images/hvm-ssd/ubuntu-focal-20.04-amd64-server-*'],
  },
  'windows-2025': {
    dataSource: 'windows_2025',
    owners: ['amazon'],
    filterValues: ['Windows_Server-2025-English-Full-Base-*'],
  },
  'windows-2022': {
    dataSource: 'windows_2022',
    owners: ['amazon'],
    filterValues: ['Windows_Server-2022-English-Full-Base-*'],
  },
  'windows-2019': {
    dataSource: 'windows_2019',
    owners: ['amazon'],
    filterValues: ['Windows_Server-2019-English-Full-Base-*'],
  },
  'rhel-9': {
    dataSource: 'rhel_9',
    owners: ['309956199498'],
    filterValues: ['RHEL-9.*_HVM-*-x86_64-*'],
  },
  'rhel-8': {
    dataSource: 'rhel_8',
    owners: ['309956199498'],
    filterValues: ['RHEL-8.*_HVM-*-x86_64-*'],
  },
  'debian-12': {
    dataSource: 'debian_12',
    owners: ['136693071363'],
    filterValues: ['debian-12-amd64-*'],
  },
  'debian-11': {
    dataSource: 'debian_11',
    owners: ['136693071363'],
    filterValues: ['debian-11-amd64-*'],
  },
  'sles-15': {
    dataSource: 'sles_15',
    owners: ['013907871322'],
    filterValues: ['suse-sles-15-sp*-v*-x86_64*'],
  },
  'macos-15': {
    dataSource: 'macos_15',
    owners: ['amazon'],
    filterValues: ['amzn-ec2-macos-15.*-x86_64*'],
  },
  'macos-14': {
    dataSource: 'macos_14',
    owners: ['amazon'],
    filterValues: ['amzn-ec2-macos-14.*-x86_64*'],
  },
};

const AMI_ALIASES: Record<string, string> = {
  'amazon-linux': 'amazon-linux-2023',
  'ubuntu': 'ubuntu-24.04',
  'windows': 'windows-2022',
  'rhel': 'rhel-9',
  'debian': 'debian-12',
  'suse': 'sles-15',
  'macos': 'macos-14',
};

export function resolveAmiKey(ami?: string): string {
  if (!ami) return 'amazon-linux-2023';
  if (AMI_CONFIGS[ami]) return ami;
  if (AMI_ALIASES[ami]) return AMI_ALIASES[ami];
  return 'amazon-linux-2023';
}

export function generateTerraform(
  nodes: ResourceNode[],
  connections: Connection[]
): TerraformBundle {
  const mainLines: string[] = [];
  const varLines: string[] = [];
  const outLines: string[] = [];
  const versionsLines: string[] = [];
  const providersLines: string[] = [];

  // versions.tf
  versionsLines.push('terraform {');
  versionsLines.push('  required_version = ">= 1.5.0"');
  versionsLines.push('  required_providers {');
  versionsLines.push('    aws = {');
  versionsLines.push('      source  = "hashicorp/aws"');
  versionsLines.push('      version = "~> 5.0"');
  versionsLines.push('    }');
  versionsLines.push('  }');
  versionsLines.push('}');
  versionsLines.push('');

  // providers.tf
  providersLines.push('provider "aws" {');
  providersLines.push('  region = var.aws_region');
  providersLines.push('}');
  providersLines.push('');

  // Default variables
  varLines.push('variable "aws_region" {');
  varLines.push('  description = "AWS region for all resources"');
  varLines.push('  type        = string');
  varLines.push('  default     = "us-east-1"');
  varLines.push('}');
  varLines.push('');
  varLines.push('variable "aws_access_key" {');
  varLines.push('  description = "AWS Access Key ID"');
  varLines.push('  type        = string');
  varLines.push('  sensitive   = true');
  varLines.push('}');
  varLines.push('');
  varLines.push('variable "aws_secret_key" {');
  varLines.push('  description = "AWS Secret Access Key"');
  varLines.push('  type        = string');
  varLines.push('  sensitive   = true');
  varLines.push('}');
  varLines.push('');

  const locals: string[] = [];
  locals.push('locals {');
  locals.push('  common_tags = {');
  locals.push('    ManagedBy   = "cloud-vizual"');
  locals.push('    Environment = "production"');
  locals.push('  }');
  locals.push('}');
  locals.push('');

  // Generate per-resource
  for (const node of nodes) {
    const ref = sanitizeName(node.name) || node.id;
    switch (node.kind) {
      case 'vpc':
        mainLines.push(`resource "aws_vpc" "${ref}" {`);
        mainLines.push(`  cidr_block           = "${node.config.cidr ?? '10.0.0.0/16'}"`);
        mainLines.push(`  enable_dns_support   = ${node.config.enable_dns_support !== false ? 'true' : 'false'}`);
        mainLines.push(`  enable_dns_hostnames = ${node.config.enable_dns_hostnames !== false ? 'true' : 'false'}`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "vpc_${ref}_id" {`);
        outLines.push(`  value = aws_vpc.${ref}.id`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'subnet':
        mainLines.push(`resource "aws_subnet" "${ref}" {`);
        mainLines.push(`  vpc_id          = data.aws_vpc.default.id`);
        mainLines.push(`  cidr_block      = "${node.config.cidr ?? '10.0.1.0/24'}"`);
        mainLines.push(`  availability_zone = "${node.config.availability_zone ?? 'us-east-1a'}"`);
        if (node.config.public) {
          mainLines.push('  map_public_ip_on_launch = true');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "subnet_${ref}_id" {`);
        outLines.push(`  value = aws_subnet.${ref}.id`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'ec2':
        mainLines.push(`resource "aws_instance" "${ref}" {`);
        // Dynamic AMI resolution based on configured OS/AMI
        const rawAmi = String(node.config.ami ?? 'amazon-linux-2023');
        if (rawAmi.startsWith('ami-')) {
          mainLines.push(`  ami           = "${rawAmi}"`);
        } else {
          const resolved = resolveAmiKey(rawAmi);
          const dsName = AMI_CONFIGS[resolved]?.dataSource ?? 'amazon_linux_2023';
          mainLines.push(`  ami           = data.aws_ami.${dsName}.id`);
        }
        mainLines.push(`  instance_type = "${node.config.instance_type ?? 't3.micro'}"`);
        if (node.config.associate_public_ip !== undefined) {
          mainLines.push(`  associate_public_ip_address = ${node.config.associate_public_ip ? 'true' : 'false'}`);
        }
        if (node.config.root_volume_size || node.config.root_volume_type) {
          mainLines.push('  root_block_device {');
          mainLines.push(`    volume_size = ${node.config.root_volume_size ?? 30}`);
          mainLines.push(`    volume_type = "${node.config.root_volume_type ?? 'gp3'}"`);
          mainLines.push('    encrypted   = true');
          mainLines.push('  }');
        }
        if (node.config.deployment_source === 'docker' && node.config.docker_image) {
          mainLines.push('  user_data = templatefile("user_data.sh", {');
          mainLines.push(`    docker_image = "${node.config.docker_image}"`);
          mainLines.push(`    docker_port  = ${node.config.docker_port ?? 80}`);
          mainLines.push('  })');
        } else if (node.config.deployment_source === 'script' && node.config.startup_script) {
          const escaped = String(node.config.startup_script).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
          mainLines.push(`  user_data = base64encode("${escaped}")`);
        } else if (node.config.deployment_source === 'git' && node.config.git_repo_url) {
          const repoUrl = String(node.config.git_repo_url).trim();
          const branch  = String(node.config.git_branch ?? 'main').trim();
          const pat     = String(node.config.git_pat_token ?? '').trim();
          // For private repos inject PAT into the HTTPS URL: https://<token>@github.com/...
          let cloneUrl = repoUrl;
          if (pat) {
            try {
              const parsed = new URL(repoUrl);
              parsed.username = pat;
              cloneUrl = parsed.toString();
            } catch { /* keep original url on parse failure */ }
          }
          // Build the bash bootstrap line-by-line (no template file needed — inline like 'script' mode)
          const lines: string[] = [
            '#!/bin/bash',
            'set -euo pipefail',
            'exec > /var/log/cloud-init-git.log 2>&1',
            '',
            '# ── Install base packages ─────────────────────────────────────────────',
            'yum update -y',
            'yum install -y git curl unzip',
            '',
            '# ── Clone repo ────────────────────────────────────────────────────────',
            `REPO_URL="${cloneUrl}"`,
            `BRANCH="${branch}"`,
            'APP_DIR="/opt/app"',
            '',
            'git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$APP_DIR"',
            'cd "$APP_DIR"',
            '',
            '# ── Auto-detect runtime and start app ────────────────────────────────',
            'if [ -f Dockerfile ]; then',
            '  # Docker project → build & run container',
            '  yum install -y docker',
            '  systemctl enable docker && systemctl start docker',
            '  docker build -t git-app .',
            '  docker run -d --restart unless-stopped -p 80:80 git-app',
            'elif [ -f package.json ]; then',
            '  # Node.js / Next.js / Vite',
            '  curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -',
            '  yum install -y nodejs',
            '  npm ci --prefer-offline',
            '  if grep -q "build" package.json; then npm run build; fi',
            '  START_CMD="npm start"',
            '  if ! grep -q \'"start"\' package.json; then START_CMD="node ."; fi',
            '  nohup $START_CMD >> /var/log/app.log 2>&1 &',
            'elif [ -f requirements.txt ] || [ -f pyproject.toml ]; then',
            '  # Python (Django / Flask / FastAPI)',
            '  yum install -y python3 python3-pip',
            '  pip3 install -r requirements.txt 2>/dev/null || pip3 install . --quiet',
            '  if [ -f manage.py ]; then',
            '    python3 manage.py migrate --noinput',
            '    nohup python3 manage.py runserver 0.0.0.0:8000 >> /var/log/app.log 2>&1 &',
            '  else',
            '    ENTRY=$(ls app.py main.py server.py 2>/dev/null | head -1)',
            '    nohup python3 "$ENTRY" >> /var/log/app.log 2>&1 &',
            '  fi',
            'elif [ -f pom.xml ] || [ -f build.gradle ]; then',
            '  # Java (Spring Boot / Maven / Gradle)',
            '  yum install -y java-21-amazon-corretto maven',
            '  mvn -q package -DskipTests 2>/dev/null || ./gradlew build -x test 2>/dev/null',
            '  JAR=$(find . -name "*.jar" -not -path "*/test*" | head -1)',
            '  nohup java -jar "$JAR" >> /var/log/app.log 2>&1 &',
            'else',
            '  echo "No recognised runtime found. Repo cloned to /opt/app."',
            'fi',
            '',
            'echo "Git → EC2 bootstrap complete."',
          ];
          const script  = lines.join('\n');
          const escaped = script.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
          mainLines.push(`  user_data = base64encode("${escaped}")`);
        }
        if (
          (node.config.deployment_source === 'docker' && node.config.docker_image) ||
          (node.config.deployment_source === 'script' && node.config.startup_script) ||
          (node.config.deployment_source === 'git' && node.config.git_repo_url)
        ) {
          mainLines.push('  user_data_replace_on_change = true');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "ec2_${ref}_public_ip" {`);
        outLines.push(`  value = aws_instance.${ref}.public_ip`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'asg':
        mainLines.push(`resource "aws_launch_template" "${ref}_lt" {`);
        const asgRawAmi = String(node.config.ami ?? 'amazon-linux-2023');
        if (asgRawAmi.startsWith('ami-')) {
          mainLines.push(`  image_id      = "${asgRawAmi}"`);
        } else {
          const resolvedAsgAmi = resolveAmiKey(asgRawAmi);
          const asgDsName = AMI_CONFIGS[resolvedAsgAmi]?.dataSource ?? 'amazon_linux_2023';
          mainLines.push(`  image_id      = data.aws_ami.${asgDsName}.id`);
        }
        mainLines.push(`  instance_type = "${node.config.instance_type ?? 't3.micro'}"`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}-lt"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        mainLines.push(`resource "aws_autoscaling_group" "${ref}" {`);
        mainLines.push(`  name                = "${node.name}"`);
        mainLines.push(`  min_size            = ${node.config.min_size ?? 1}`);
        mainLines.push(`  max_size            = ${node.config.max_size ?? 4}`);
        mainLines.push(`  desired_capacity    = ${node.config.desired ?? 2}`);
        mainLines.push(`  vpc_zone_identifier = [data.aws_subnets.default.ids]`);
        mainLines.push('  launch_template {');
        mainLines.push(`    id      = aws_launch_template.${ref}_lt.id`);
        mainLines.push('    version = "$Latest"');
        mainLines.push('  }');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        break;

      case 'alb': {
        // HTTPS listeners require an ACM certificate ARN.
        // Default to HTTP so `terraform apply` works out of the box.
        // If the user explicitly selects HTTPS, we add a cert_arn variable.
        const albProtocol = String(node.config.protocol ?? 'HTTP').toUpperCase();
        const albPort = albProtocol === 'HTTPS' ? 443 : Number(node.config.port ?? 80);
        const needsCert = albProtocol === 'HTTPS';
        mainLines.push(`resource "aws_lb" "${ref}" {`);
        mainLines.push(`  name               = "${sanitizeName(node.name).slice(0, 32)}"`);
        mainLines.push('  internal           = false');
        mainLines.push('  load_balancer_type = "application"');
        mainLines.push('  subnets            = data.aws_subnets.default.ids');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        mainLines.push(`resource "aws_lb_listener" "${ref}_listener" {`);
        mainLines.push(`  load_balancer_arn = aws_lb.${ref}.arn`);
        mainLines.push(`  port              = "${albPort}"`);
        mainLines.push(`  protocol          = "${albProtocol}"`);
        if (needsCert) {
          mainLines.push('  certificate_arn   = var.alb_certificate_arn');
          varLines.push('variable "alb_certificate_arn" {');
          varLines.push('  description = "ACM certificate ARN for HTTPS ALB listener"');
          varLines.push('  type        = string');
          varLines.push('}');
          varLines.push('');
        }
        mainLines.push('  default_action {');
        mainLines.push('    type = "fixed-response"');
        mainLines.push('    fixed_response {');
        mainLines.push('      content_type = "text/plain"');
        mainLines.push('      status_code  = "200"');
        mainLines.push('    }');
        mainLines.push('  }');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "alb_${ref}_dns" {`);
        outLines.push(`  value = aws_lb.${ref}.dns_name`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'lambda':
        mainLines.push(`resource "aws_lambda_function" "${ref}" {`);
        mainLines.push(`  function_name = "${sanitizeName(node.name)}"`);
        mainLines.push(`  handler       = "${node.config.handler ?? 'index.handler'}"`);
        mainLines.push(`  runtime       = "${node.config.runtime ?? 'nodejs20.x'}"`);
        mainLines.push(`  memory_size   = ${node.config.memory ?? 256}`);
        mainLines.push(`  timeout       = ${node.config.timeout ?? 30}`);
        mainLines.push('  filename      = "lambda_payload.zip"');
        mainLines.push('  source_code_hash = filebase64sha256("lambda_payload.zip")');
        mainLines.push('  role          = aws_iam_role.lambda_role.arn');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "lambda_${ref}_invoke_arn" {`);
        outLines.push(`  value = aws_lambda_function.${ref}.invoke_arn`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'rds':
        const engine = String(node.config.engine ?? 'postgres');
        const engineMap: Record<string, string> = {
          postgres: 'postgres',
          mysql: 'mysql',
          mariadb: 'mariadb',
        };
        mainLines.push(`resource "aws_db_instance" "${ref}" {`);
        mainLines.push(`  engine               = "${engineMap[engine] ?? engine}"`);
        mainLines.push(`  engine_version       = "${engine === 'postgres' ? '16.2' : engine === 'mysql' ? '8.0.35' : '10.11.6'}"`);
        mainLines.push(`  instance_class       = "${node.config.instance_class ?? 'db.t3.micro'}"`);
        mainLines.push(`  allocated_storage    = ${node.config.allocated_storage ?? 20}`);
        mainLines.push(`  storage_type         = "${node.config.storage_type ?? 'gp3'}"`);
        if (node.config.database_name) {
          mainLines.push(`  db_name              = "${node.config.database_name}"`);
        }
        mainLines.push('  username             = "admin"');
        mainLines.push('  password             = var.db_password');
        mainLines.push(`  multi_az             = ${node.config.multi_az ? 'true' : 'false'}`);
        mainLines.push('  storage_encrypted    = true');
        mainLines.push('  publicly_accessible  = false');
        mainLines.push('  skip_final_snapshot  = false');
        mainLines.push(`  backup_retention_period = ${node.config.backup_retention_period ?? 7}`);
        mainLines.push('  deletion_protection     = true');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        varLines.push('variable "db_password" {');
        varLines.push('  description = "Master password for RDS"');
        varLines.push('  type        = string');
        varLines.push('  sensitive   = true');
        varLines.push('}');
        varLines.push('');
        outLines.push(`output "rds_${ref}_endpoint" {`);
        outLines.push(`  value = aws_db_instance.${ref}.endpoint`);
        outLines.push('}');
        outLines.push('');
        break;

      case 's3':
        const bucketName = sanitizeName(node.name).slice(0, 63);
        mainLines.push(`resource "aws_s3_bucket" "${ref}" {`);
        mainLines.push(`  bucket = "${bucketName}"`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        if (node.config.versioning) {
          mainLines.push(`resource "aws_s3_bucket_versioning" "${ref}_ver" {`);
          mainLines.push(`  bucket = aws_s3_bucket.${ref}.id`);
          mainLines.push('  versioning_configuration {');
          mainLines.push('    status = "Enabled"');
          mainLines.push('  }');
          mainLines.push('}');
          mainLines.push('');
        }
        mainLines.push(`resource "aws_s3_bucket_server_side_encryption_configuration" "${ref}_enc" {`);
        mainLines.push(`  bucket = aws_s3_bucket.${ref}.id`);
        mainLines.push('  rule {');
        mainLines.push('    apply_server_side_encryption_by_default {');
        mainLines.push(`      sse_algorithm = "${node.config.encryption ?? 'AES256'}"`);
        mainLines.push('    }');
        mainLines.push('  }');
        mainLines.push('}');
        mainLines.push('');
        if (node.config.block_public_access !== false) {
          mainLines.push(`resource "aws_s3_bucket_public_access_block" "${ref}_pab" {`);
          mainLines.push(`  bucket = aws_s3_bucket.${ref}.id`);
          mainLines.push('  block_public_acls       = true');
          mainLines.push('  block_public_policy     = true');
          mainLines.push('  ignore_public_acls      = true');
          mainLines.push('  restrict_public_buckets = true');
          mainLines.push('}');
          mainLines.push('');
        }
        outLines.push(`output "s3_${ref}_bucket" {`);
        outLines.push(`  value = aws_s3_bucket.${ref}.id`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'cloudfront':
        mainLines.push(`resource "aws_cloudfront_distribution" "${ref}" {`);
        mainLines.push('  enabled             = true');
        mainLines.push('  is_ipv6_enabled     = true');
        mainLines.push(`  price_class         = "${node.config.price_class ?? 'PriceClass_100'}"`);
        mainLines.push('  default_cache_behavior {');
        mainLines.push('    allowed_methods  = ["GET", "HEAD", "OPTIONS"]');
        mainLines.push('    cached_methods   = ["GET", "HEAD"]');
        mainLines.push('    forwarded_values {');
        mainLines.push('      query_string = false');
        mainLines.push('      cookies {');
        mainLines.push('        forward = "none"');
        mainLines.push('      }');
        mainLines.push('    }');
        mainLines.push('    viewer_protocol_policy = "redirect-to-https"');
        mainLines.push('    min_ttl                = 0');
        mainLines.push('    default_ttl            = 3600');
        mainLines.push('    max_ttl                = 86400');
        mainLines.push('  }');
        mainLines.push('  restrictions {');
        mainLines.push('    geo_restriction {');
        mainLines.push('      restriction_type = "none"');
        mainLines.push('    }');
        mainLines.push('  }');
        mainLines.push('  viewer_certificate {');
        mainLines.push('    cloudfront_default_certificate = true');
        mainLines.push('  }');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "cloudfront_${ref}_domain" {`);
        outLines.push(`  value = aws_cloudfront_distribution.${ref}.domain_name`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'iam':
        mainLines.push(`resource "aws_iam_role" "${ref}" {`);
        mainLines.push(`  name = "${sanitizeName(node.name)}"`);
        mainLines.push('  assume_role_policy = jsonencode({');
        mainLines.push('    Version = "2012-10-17"');
        mainLines.push('    Statement = [{');
        mainLines.push('      Action = "sts:AssumeRole"');
        mainLines.push('      Effect = "Allow"');
        mainLines.push('      Principal = { Service = "ec2.amazonaws.com" }');
        mainLines.push('    }]');
        mainLines.push('  })');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        break;

      case 'security_group':
        mainLines.push(`resource "aws_security_group" "${ref}" {`);
        mainLines.push(`  name        = "${sanitizeName(node.name)}"`);
        mainLines.push(`  description = "Security group for ${node.name}"`);
        mainLines.push('  vpc_id      = data.aws_vpc.default.id');
        mainLines.push('  ingress {');
        mainLines.push(`    from_port   = ${node.config.port ?? 80}`);
        mainLines.push(`    to_port     = ${node.config.port ?? 80}`);
        mainLines.push(`    protocol    = "${node.config.protocol ?? 'tcp'}"`);
        mainLines.push(`    cidr_blocks = ["${node.config.cidr_ingress ?? '0.0.0.0/0'}"]`);
        mainLines.push('  }');
        if (node.config.allow_all_egress !== false) {
          mainLines.push('  egress {');
          mainLines.push('    from_port   = 0');
          mainLines.push('    to_port     = 0');
          mainLines.push('    protocol    = "-1"');
          mainLines.push('    cidr_blocks = ["0.0.0.0/0"]');
          mainLines.push('  }');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "sg_${ref}_id" {`);
        outLines.push(`  value = aws_security_group.${ref}.id`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'dynamodb':
        const hashKey = String(node.config.hash_key ?? 'id');
        const hashType = String(node.config.hash_key_type ?? 'S');
        const billing = String(node.config.billing_mode ?? 'PAY_PER_REQUEST');
        mainLines.push(`resource "aws_dynamodb_table" "${ref}" {`);
        mainLines.push(`  name         = "${sanitizeName(node.name)}"`);
        mainLines.push(`  billing_mode = "${billing}"`);
        mainLines.push(`  hash_key     = "${hashKey}"`);
        mainLines.push('  attribute {');
        mainLines.push(`    name = "${hashKey}"`);
        mainLines.push(`    type = "${hashType}"`);
        mainLines.push('  }');
        if (node.config.point_in_time_recovery !== false) {
          mainLines.push('  point_in_time_recovery {');
          mainLines.push('    enabled = true');
          mainLines.push('  }');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "dynamodb_${ref}_arn" {`);
        outLines.push(`  value = aws_dynamodb_table.${ref}.arn`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'elasticache':
        const ecEngine = String(node.config.engine ?? 'redis');
        mainLines.push(`resource "aws_elasticache_cluster" "${ref}" {`);
        mainLines.push(`  cluster_id           = "${sanitizeName(node.name).slice(0, 50)}"`);
        mainLines.push(`  engine               = "${ecEngine}"`);
        mainLines.push(`  node_type            = "${node.config.node_type ?? 'cache.t3.micro'}"`);
        mainLines.push(`  num_cache_nodes      = ${node.config.num_cache_nodes ?? 1}`);
        mainLines.push(`  port                 = ${node.config.port ?? (ecEngine === 'redis' ? 6379 : 11211)}`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "elasticache_${ref}_endpoint" {`);
        outLines.push(`  value = aws_elasticache_cluster.${ref}.configuration_endpoint`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'sqs':
        const isFifo = Boolean(node.config.fifo_queue);
        const qName = isFifo && !node.name.endsWith('.fifo')
          ? `${sanitizeName(node.name)}.fifo`
          : sanitizeName(node.name);
        mainLines.push(`resource "aws_sqs_queue" "${ref}" {`);
        mainLines.push(`  name                       = "${qName}"`);
        mainLines.push(`  fifo_queue                 = ${isFifo ? 'true' : 'false'}`);
        mainLines.push(`  visibility_timeout_seconds = ${node.config.visibility_timeout ?? 30}`);
        mainLines.push(`  message_retention_seconds  = ${node.config.message_retention ?? 345600}`);
        if (node.config.encryption !== false) {
          mainLines.push('  sqs_managed_sse_enabled    = true');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "sqs_${ref}_url" {`);
        outLines.push(`  value = aws_sqs_queue.${ref}.url`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'sns':
        const isFifoTopic = Boolean(node.config.fifo_topic);
        const tName = isFifoTopic && !node.name.endsWith('.fifo')
          ? `${sanitizeName(node.name)}.fifo`
          : sanitizeName(node.name);
        mainLines.push(`resource "aws_sns_topic" "${ref}" {`);
        mainLines.push(`  name       = "${tName}"`);
        mainLines.push(`  fifo_topic = ${isFifoTopic ? 'true' : 'false'}`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "sns_${ref}_arn" {`);
        outLines.push(`  value = aws_sns_topic.${ref}.arn`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'apigateway':
        mainLines.push(`resource "aws_apigatewayv2_api" "${ref}" {`);
        mainLines.push(`  name          = "${sanitizeName(node.name)}"`);
        mainLines.push(`  protocol_type = "${node.config.protocol_type ?? 'HTTP'}"`);
        if (node.config.cors !== false) {
          mainLines.push('  cors_configuration {');
          mainLines.push('    allow_headers = ["*"]');
          mainLines.push('    allow_methods = ["*"]');
          mainLines.push('    allow_origins = ["*"]');
          mainLines.push('  }');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "apigw_${ref}_endpoint" {`);
        outLines.push(`  value = aws_apigatewayv2_api.${ref}.api_endpoint`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'igw':
        mainLines.push(`resource "aws_internet_gateway" "${ref}" {`);
        mainLines.push('  vpc_id = data.aws_vpc.default.id');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "igw_${ref}_id" {`);
        outLines.push(`  value = aws_internet_gateway.${ref}.id`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'nat_gateway':
        mainLines.push(`resource "aws_eip" "${ref}_eip" {`);
        mainLines.push('  domain = "vpc"');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}-eip"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        mainLines.push(`resource "aws_nat_gateway" "${ref}" {`);
        mainLines.push(`  allocation_id     = aws_eip.${ref}_eip.id`);
        mainLines.push('  subnet_id         = data.aws_subnets.default.ids[0]');
        mainLines.push(`  connectivity_type = "${node.config.connectivity_type ?? 'public'}"`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "nat_${ref}_public_ip" {`);
        outLines.push(`  value = aws_eip.${ref}_eip.public_ip`);
        outLines.push('}');
        outLines.push('');
        break;

      case 'ecs': {
        const containerPort = node.config.container_port ?? 80;
        const ecsLaunch = String(node.config.launch_type ?? 'FARGATE');
        mainLines.push(`resource "aws_ecs_cluster" "${ref}_cluster" {`);
        mainLines.push(`  name = "${sanitizeName(node.name)}-cluster"`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}-cluster"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        mainLines.push(`resource "aws_ecs_task_definition" "${ref}_task" {`);
        mainLines.push(`  family                   = "${sanitizeName(node.name)}"`);
        mainLines.push(`  requires_compatibilities = ["${ecsLaunch}"]`);
        mainLines.push('  network_mode             = "awsvpc"');
        mainLines.push(`  cpu                      = "${node.config.cpu ?? '256'}"`);
        mainLines.push(`  memory                   = "${node.config.memory ?? '512'}"`);
        mainLines.push('  execution_role_arn       = aws_iam_role.ecs_execution_role.arn');
        mainLines.push('  container_definitions = jsonencode([{');
        mainLines.push(`    name      = "${sanitizeName(node.name)}"`);
        mainLines.push(`    image     = "${node.config.container_image ?? 'nginx:latest'}"`);
        mainLines.push(`    portMappings = [{ containerPort = ${containerPort}, protocol = "tcp" }]`);
        mainLines.push('    essential = true');
        mainLines.push('  }])');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        mainLines.push(`resource "aws_ecs_service" "${ref}" {`);
        mainLines.push(`  name            = "${sanitizeName(node.name)}"`);
        mainLines.push(`  cluster         = aws_ecs_cluster.${ref}_cluster.id`);
        mainLines.push(`  task_definition = aws_ecs_task_definition.${ref}_task.arn`);
        mainLines.push(`  desired_count   = ${node.config.desired_count ?? 2}`);
        mainLines.push(`  launch_type     = "${ecsLaunch}"`);
        mainLines.push('  network_configuration {');
        mainLines.push('    subnets          = data.aws_subnets.default.ids');
        mainLines.push(`    assign_public_ip = ${node.config.assign_public_ip !== false ? 'true' : 'false'}`);
        mainLines.push('  }');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        // ECS execution role
        mainLines.push('resource "aws_iam_role" "ecs_execution_role" {');
        mainLines.push('  name = "ecs-execution-role"');
        mainLines.push('  assume_role_policy = jsonencode({');
        mainLines.push('    Version = "2012-10-17"');
        mainLines.push('    Statement = [{ Action = "sts:AssumeRole", Effect = "Allow", Principal = { Service = "ecs-tasks.amazonaws.com" } }]');
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        mainLines.push('resource "aws_iam_role_policy_attachment" "ecs_execution_role_policy" {');
        mainLines.push('  role       = aws_iam_role.ecs_execution_role.name');
        mainLines.push('  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "ecs_${ref}_cluster_arn" {`);
        outLines.push(`  value = aws_ecs_cluster.${ref}_cluster.arn`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'eks': {
        mainLines.push(`resource "aws_eks_cluster" "${ref}" {`);
        mainLines.push(`  name     = "${sanitizeName(node.name)}"`);
        mainLines.push(`  version  = "${node.config.kubernetes_version ?? '1.29'}"`);
        mainLines.push('  role_arn = aws_iam_role.eks_cluster_role.arn');
        mainLines.push('  vpc_config {');
        mainLines.push('    subnet_ids              = data.aws_subnets.default.ids');
        mainLines.push(`    endpoint_public_access  = ${node.config.endpoint_public_access !== false ? 'true' : 'false'}`);
        mainLines.push('    endpoint_private_access = true');
        mainLines.push('  }');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        mainLines.push(`resource "aws_eks_node_group" "${ref}_nodes" {`);
        mainLines.push(`  cluster_name    = aws_eks_cluster.${ref}.name`);
        mainLines.push('  node_group_name = "default"');
        mainLines.push('  node_role_arn   = aws_iam_role.eks_node_role.arn');
        mainLines.push('  subnet_ids      = data.aws_subnets.default.ids');
        mainLines.push(`  instance_types  = ["${node.config.node_instance_type ?? 't3.medium'}"]`);
        mainLines.push('  scaling_config {');
        mainLines.push(`    desired_size = ${node.config.desired_nodes ?? 2}`);
        mainLines.push(`    max_size     = ${node.config.max_nodes ?? 3}`);
        mainLines.push(`    min_size     = ${node.config.min_nodes ?? 1}`);
        mainLines.push('  }');
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}-node-group"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        // EKS IAM roles
        mainLines.push('resource "aws_iam_role" "eks_cluster_role" {');
        mainLines.push('  name = "eks-cluster-role"');
        mainLines.push('  assume_role_policy = jsonencode({');
        mainLines.push('    Version = "2012-10-17"');
        mainLines.push('    Statement = [{ Action = "sts:AssumeRole", Effect = "Allow", Principal = { Service = "eks.amazonaws.com" } }]');
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        mainLines.push('resource "aws_iam_role" "eks_node_role" {');
        mainLines.push('  name = "eks-node-role"');
        mainLines.push('  assume_role_policy = jsonencode({');
        mainLines.push('    Version = "2012-10-17"');
        mainLines.push('    Statement = [{ Action = "sts:AssumeRole", Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" } }]');
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "eks_${ref}_endpoint" {`);
        outLines.push(`  value = aws_eks_cluster.${ref}.endpoint`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'ecr': {
        const repoName = String(node.config.repository_name ?? sanitizeName(node.name));
        mainLines.push(`resource "aws_ecr_repository" "${ref}" {`);
        mainLines.push(`  name                 = "${repoName}"`);
        mainLines.push(`  image_tag_mutability = "${node.config.image_tag_mutability ?? 'MUTABLE'}"`);
        if (node.config.scan_on_push !== false) {
          mainLines.push('  image_scanning_configuration {');
          mainLines.push('    scan_on_push = true');
          mainLines.push('  }');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        if (node.config.lifecycle_days) {
          mainLines.push(`resource "aws_ecr_lifecycle_policy" "${ref}_lifecycle" {`);
          mainLines.push(`  repository = aws_ecr_repository.${ref}.name`);
          mainLines.push('  policy = jsonencode({');
          mainLines.push('    rules = [{');
          mainLines.push('      rulePriority = 1');
          mainLines.push(`      description  = "Expire images older than ${node.config.lifecycle_days} days"`);
          mainLines.push('      selection = { tagStatus = "any", countType = "sinceImagePushed"');
          mainLines.push(`        countUnit = "days", countNumber = ${node.config.lifecycle_days} }`);
          mainLines.push('      action = { type = "expire" }');
          mainLines.push('    }]');
          mainLines.push('  })');
          mainLines.push('}');
          mainLines.push('');
        }
        outLines.push(`output "ecr_${ref}_url" {`);
        outLines.push(`  value = aws_ecr_repository.${ref}.repository_url`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'cloudwatch': {
        mainLines.push(`resource "aws_cloudwatch_metric_alarm" "${ref}" {`);
        mainLines.push(`  alarm_name          = "${sanitizeName(node.name)}"`);
        mainLines.push(`  comparison_operator = "${node.config.comparison_operator ?? 'GreaterThanOrEqualToThreshold'}"`);
        mainLines.push(`  evaluation_periods  = ${node.config.evaluation_periods ?? 2}`);
        mainLines.push(`  metric_name         = "${node.config.metric_name ?? 'CPUUtilization'}"`);
        mainLines.push(`  namespace           = "${node.config.namespace ?? 'AWS/EC2'}"`);
        mainLines.push(`  period              = ${node.config.period ?? 300}`);
        mainLines.push(`  statistic           = "${node.config.statistic ?? 'Average'}"`);
        mainLines.push(`  threshold           = ${node.config.threshold ?? 80}`);
        mainLines.push(`  treat_missing_data  = "${node.config.treat_missing_data ?? 'notBreaching'}"`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        break;
      }

      case 'route53': {
        const isPrivate = node.config.zone_type === 'private';
        mainLines.push(`resource "aws_route53_zone" "${ref}" {`);
        mainLines.push(`  name = "${node.config.domain_name ?? 'example.com'}"`);
        if (isPrivate) {
          mainLines.push('  vpc {');
          mainLines.push('    vpc_id = data.aws_vpc.default.id');
          mainLines.push('  }');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        if (node.config.health_check) {
          mainLines.push(`resource "aws_route53_health_check" "${ref}_hc" {`);
          mainLines.push(`  fqdn              = "${node.config.domain_name ?? 'example.com'}"`);
          mainLines.push('  port              = 443');
          mainLines.push('  type              = "HTTPS"');
          mainLines.push('  resource_path     = "/"');
          mainLines.push('  failure_threshold = "3"');
          mainLines.push('  request_interval  = "30"');
          mainLines.push('  tags = merge(local.common_tags, {');
          mainLines.push(`    Name = "${node.name}-health-check"`);
          mainLines.push('  })');
          mainLines.push('}');
          mainLines.push('');
        }
        outLines.push(`output "route53_${ref}_zone_id" {`);
        outLines.push(`  value = aws_route53_zone.${ref}.zone_id`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'secrets_manager': {
        const secretName = String(node.config.secret_name ?? sanitizeName(node.name));
        mainLines.push(`resource "aws_secretsmanager_secret" "${ref}" {`);
        mainLines.push(`  name = "${secretName}"`);
        if (node.config.kms_encryption) {
          mainLines.push(`  kms_key_id = aws_kms_key.${ref}_key.id`);
        }
        mainLines.push(`  recovery_window_in_days = 7`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        if (node.config.rotation_enabled) {
          mainLines.push(`resource "aws_secretsmanager_secret_rotation" "${ref}_rotation" {`);
          mainLines.push(`  secret_id           = aws_secretsmanager_secret.${ref}.id`);
          mainLines.push('  rotation_lambda_arn = var.rotation_lambda_arn');
          mainLines.push('  rotation_rules {');
          mainLines.push(`    automatically_after_days = ${node.config.rotation_days ?? 30}`);
          mainLines.push('  }');
          mainLines.push('}');
          mainLines.push('');
        }
        outLines.push(`output "secret_${ref}_arn" {`);
        outLines.push(`  value = aws_secretsmanager_secret.${ref}.arn`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'cognito': {
        mainLines.push(`resource "aws_cognito_user_pool" "${ref}" {`);
        mainLines.push(`  name = "${sanitizeName(node.name)}"`);
        const usernameAttr = String(node.config.username_attributes ?? 'email');
        if (usernameAttr !== 'username') {
          mainLines.push(`  username_attributes = ["${usernameAttr}"]`);
        }
        mainLines.push(`  mfa_configuration = "${node.config.mfa_configuration ?? 'OFF'}"`);
        mainLines.push('  password_policy {');
        mainLines.push(`    minimum_length    = ${node.config.password_minimum_length ?? 8}`);
        mainLines.push(`    require_uppercase = ${node.config.require_uppercase !== false ? 'true' : 'false'}`);
        mainLines.push(`    require_numbers   = ${node.config.require_numbers !== false ? 'true' : 'false'}`);
        mainLines.push(`    require_symbols   = ${node.config.require_symbols ? 'true' : 'false'}`);
        mainLines.push('  }');
        if (node.config.account_recovery) {
          mainLines.push('  account_recovery_setting {');
          mainLines.push('    recovery_mechanism {');
          mainLines.push(`      name     = "${String(node.config.account_recovery).replace(/_only$|_or_.*$/, '')}"`);
          mainLines.push('      priority = 1');
          mainLines.push('    }');
          mainLines.push('  }');
        }
        mainLines.push(`  self_sign_up_enabled = ${node.config.allow_self_signup !== false ? 'true' : 'false'}`);
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "cognito_${ref}_pool_id" {`);
        outLines.push(`  value = aws_cognito_user_pool.${ref}.id`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'kinesis': {
        const streamMode = String(node.config.stream_mode ?? 'ON_DEMAND');
        mainLines.push(`resource "aws_kinesis_stream" "${ref}" {`);
        mainLines.push(`  name             = "${sanitizeName(node.name)}"`);
        if (streamMode === 'PROVISIONED') {
          mainLines.push(`  shard_count      = ${node.config.shard_count ?? 1}`);
        }
        mainLines.push(`  retention_period = ${node.config.retention_period ?? 24}`);
        mainLines.push('  stream_mode_details {');
        mainLines.push(`    stream_mode = "${streamMode}"`);
        mainLines.push('  }');
        if (node.config.encryption !== false) {
          mainLines.push('  encryption_type = "KMS"');
          mainLines.push('  kms_key_id      = "alias/aws/kinesis"');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "kinesis_${ref}_arn" {`);
        outLines.push(`  value = aws_kinesis_stream.${ref}.arn`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'waf': {
        mainLines.push(`resource "aws_wafv2_web_acl" "${ref}" {`);
        mainLines.push(`  name  = "${sanitizeName(node.name)}"`);
        mainLines.push(`  scope = "${node.config.scope ?? 'REGIONAL'}"`);
        const wafAction = String(node.config.default_action ?? 'allow');
        mainLines.push('  default_action {');
        mainLines.push(`    ${wafAction} {}`);
        mainLines.push('  }');
        mainLines.push('  visibility_config {');
        mainLines.push('    cloudwatch_metrics_enabled = true');
        mainLines.push(`    metric_name                = "${sanitizeName(node.name)}-waf"`);
        mainLines.push('    sampled_requests_enabled   = true');
        mainLines.push('  }');
        if (node.config.aws_managed_rules !== false) {
          mainLines.push('  rule {');
          mainLines.push('    name     = "AWSManagedRulesCommonRuleSet"');
          mainLines.push('    priority = 1');
          mainLines.push('    override_action { none {} }');
          mainLines.push('    statement {');
          mainLines.push('      managed_rule_group_statement {');
          mainLines.push('        name        = "AWSManagedRulesCommonRuleSet"');
          mainLines.push('        vendor_name = "AWS"');
          mainLines.push('      }');
          mainLines.push('    }');
          mainLines.push('    visibility_config {');
          mainLines.push('      cloudwatch_metrics_enabled = true');
          mainLines.push('      metric_name                = "AWSManagedRulesCommonRuleSet"');
          mainLines.push('      sampled_requests_enabled   = true');
          mainLines.push('    }');
          mainLines.push('  }');
        }
        if (node.config.rate_limit) {
          mainLines.push('  rule {');
          mainLines.push('    name     = "RateLimitRule"');
          mainLines.push('    priority = 2');
          mainLines.push('    action { block {} }');
          mainLines.push('    statement {');
          mainLines.push('      rate_based_statement {');
          mainLines.push(`        limit              = ${node.config.rate_limit}`);
          mainLines.push('        aggregate_key_type = "IP"');
          mainLines.push('      }');
          mainLines.push('    }');
          mainLines.push('    visibility_config {');
          mainLines.push('      cloudwatch_metrics_enabled = true');
          mainLines.push('      metric_name                = "RateLimitRule"');
          mainLines.push('      sampled_requests_enabled   = true');
          mainLines.push('    }');
          mainLines.push('  }');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "waf_${ref}_arn" {`);
        outLines.push(`  value = aws_wafv2_web_acl.${ref}.arn`);
        outLines.push('}');
        outLines.push('');
        break;
      }

      case 'elasticsearchservice': {
        const esDomainName = sanitizeName(node.name).slice(0, 28);
        mainLines.push(`resource "aws_opensearch_domain" "${ref}" {`);
        mainLines.push(`  domain_name    = "${esDomainName}"`);
        mainLines.push(`  engine_version = "${node.config.engine_version ?? 'OpenSearch_2.11'}"`);
        mainLines.push('  cluster_config {');
        mainLines.push(`    instance_type  = "${node.config.instance_type ?? 't3.small.search'}"`);
        mainLines.push(`    instance_count = ${node.config.instance_count ?? 1}`);
        if (node.config.dedicated_master) {
          mainLines.push('    dedicated_master_enabled = true');
          mainLines.push('    dedicated_master_type    = "t3.small.search"');
          mainLines.push('    dedicated_master_count   = 3');
        }
        mainLines.push('  }');
        mainLines.push('  ebs_options {');
        mainLines.push('    ebs_enabled = true');
        mainLines.push(`    volume_size = ${node.config.volume_size ?? 10}`);
        mainLines.push('  }');
        if (node.config.encrypt_at_rest !== false) {
          mainLines.push('  encrypt_at_rest { enabled = true }');
        }
        if (node.config.node_to_node_encryption !== false) {
          mainLines.push('  node_to_node_encryption { enabled = true }');
        }
        mainLines.push('  tags = merge(local.common_tags, {');
        mainLines.push(`    Name = "${node.name}"`);
        mainLines.push('  })');
        mainLines.push('}');
        mainLines.push('');
        outLines.push(`output "opensearch_${ref}_endpoint" {`);
        outLines.push(`  value = aws_opensearch_domain.${ref}.endpoint`);
        outLines.push('}');
        outLines.push('');
        break;
      }
    }
  }

  // AMI data sources if any ec2/asg exists
  if (nodes.some((n) => n.kind === 'ec2' || n.kind === 'asg')) {
    const usedAmiKeys = new Set<string>();
    for (const n of nodes) {
      if (n.kind === 'ec2' || n.kind === 'asg') {
        const raw = String(n.config.ami ?? 'amazon-linux-2023');
        if (!raw.startsWith('ami-')) {
          usedAmiKeys.add(resolveAmiKey(raw));
        }
      }
    }
    if (usedAmiKeys.size === 0) {
      usedAmiKeys.add('amazon-linux-2023');
    }
    for (const key of Array.from(usedAmiKeys).sort()) {
      const conf = AMI_CONFIGS[key];
      if (conf) {
        mainLines.push(`data "aws_ami" "${conf.dataSource}" {`);
        mainLines.push('  most_recent = true');
        mainLines.push(`  owners      = ${JSON.stringify(conf.owners)}`);
        mainLines.push('  filter {');
        mainLines.push('    name   = "name"');
        mainLines.push(`    values = ${JSON.stringify(conf.filterValues)}`);
        mainLines.push('  }');
        mainLines.push('}');
        mainLines.push('');
      }
    }
  }

  const mainContent = [
    '# Generated by Cloud Vizual',
    '# This Terraform configuration was auto-generated from a visual architecture diagram.',
    '',
    locals.join('\n'),
    mainLines.join('\n'),
  ].join('\n');
  const variablesContent = varLines.join('\n');
  const outputsContent = outLines.join('\n') || '# No outputs defined';
  const versionsContent = versionsLines.join('\n');
  const providersContent = providersLines.join('\n');
  const tfvarsContent = `# Example terraform.tfvars\naws_region = "us-east-1"\n# aws_access_key = "..."\n# aws_secret_key = "..."\n`;
  const readmeContent = `# Cloud Vizual Terraform Infrastructure\n\nAuto-generated Terraform configuration.\n\n## Structure\n- \`main.tf\` - Core resource definitions & locals\n- \`variables.tf\` - Input variables\n- \`outputs.tf\` - Output values\n- \`providers.tf\` - AWS provider definition\n- \`versions.tf\` - Required Terraform and provider versions\n- \`terraform.tfvars.example\` - Sample variable values\n\n## Quick Start\n\`\`\`bash\nterraform init\nterraform plan\nterraform apply\n\`\`\`\n`;

  const allFiles: Record<string, string> = {
    'main.tf': mainContent,
    'variables.tf': variablesContent,
    'outputs.tf': outputsContent,
    'providers.tf': providersContent,
    'versions.tf': versionsContent,
    'terraform.tfvars.example': tfvarsContent,
    'README.md': readmeContent,
  };

  // Inject a readable git_deploy.sh for every EC2 that uses Git deployment
  // This is the exact script embedded as user_data — users can inspect / modify it.
  const gitEc2Nodes = nodes.filter(
    (n) => n.kind === 'ec2' && n.config.deployment_source === 'git' && n.config.git_repo_url
  );
  if (gitEc2Nodes.length > 0) {
    const gitScriptHeader = [
      '#!/bin/bash',
      '# git_deploy.sh — EC2 bootstrap script generated by Cloud Vizual',
      '# This file is embedded as base64-encoded user_data in main.tf.',
      '# It runs automatically on first boot of the EC2 instance.',
      '# You can customise it and re-run: sudo bash /opt/git_deploy.sh',
      '',
      'set -euo pipefail',
      'exec > /var/log/cloud-init-git.log 2>&1',
      '',
      '# ── Install base packages ─────────────────────────────────────────────',
      'yum update -y',
      'yum install -y git curl unzip',
      '',
    ].join('\n');

    const gitScriptBody = gitEc2Nodes.map((n) => {
      const repoUrl = String(n.config.git_repo_url).trim();
      const branch  = String(n.config.git_branch ?? 'main').trim();
      const pat     = String(n.config.git_pat_token ?? '').trim();
      let cloneUrl  = repoUrl;
      if (pat) {
        try { const p = new URL(repoUrl); p.username = pat; cloneUrl = p.toString(); } catch { /**/ }
      }
      return [
        `# ── EC2: ${n.name} ──────────────────────────────────────────────────────`,
        `REPO_URL="${cloneUrl}"`,
        `BRANCH="${branch}"`,
        'APP_DIR="/opt/app"',
        '',
        'git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$APP_DIR"',
        'cd "$APP_DIR"',
        '',
        '# ── Auto-detect runtime and start app ────────────────────────────────',
        'if [ -f Dockerfile ]; then',
        '  yum install -y docker',
        '  systemctl enable docker && systemctl start docker',
        '  docker build -t git-app .',
        '  docker run -d --restart unless-stopped -p 80:80 git-app',
        'elif [ -f package.json ]; then',
        '  curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -',
        '  yum install -y nodejs',
        '  npm ci --prefer-offline',
        '  if grep -q "build" package.json; then npm run build; fi',
        '  START_CMD="npm start"',
        '  if ! grep -q \'"start"\' package.json; then START_CMD="node ."; fi',
        '  nohup $START_CMD >> /var/log/app.log 2>&1 &',
        'elif [ -f requirements.txt ] || [ -f pyproject.toml ]; then',
        '  yum install -y python3 python3-pip',
        '  pip3 install -r requirements.txt 2>/dev/null || pip3 install . --quiet',
        '  if [ -f manage.py ]; then',
        '    python3 manage.py migrate --noinput',
        '    nohup python3 manage.py runserver 0.0.0.0:8000 >> /var/log/app.log 2>&1 &',
        '  else',
        '    ENTRY=$(ls app.py main.py server.py 2>/dev/null | head -1)',
        '    nohup python3 "$ENTRY" >> /var/log/app.log 2>&1 &',
        '  fi',
        'elif [ -f pom.xml ] || [ -f build.gradle ]; then',
        '  yum install -y java-21-amazon-corretto maven',
        '  mvn -q package -DskipTests 2>/dev/null || ./gradlew build -x test 2>/dev/null',
        '  JAR=$(find . -name "*.jar" -not -path "*/test*" | head -1)',
        '  nohup java -jar "$JAR" >> /var/log/app.log 2>&1 &',
        'else',
        '  echo "No recognised runtime. Repo cloned to /opt/app."',
        'fi',
        '',
        'echo "Git → EC2 bootstrap complete for ' + n.name + '."',
      ].join('\n');
    }).join('\n\n');

    allFiles['git_deploy.sh'] = gitScriptHeader + gitScriptBody;
  }

  return {
    main: mainContent,
    variables: variablesContent,
    outputs: outputsContent,
    providers: providersContent,
    versions: versionsContent,
    allFiles,
  };
}
