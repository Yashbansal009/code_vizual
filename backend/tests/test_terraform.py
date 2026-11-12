"""Tests for the Terraform generator."""
import pytest
from app.schemas.architecture import ArchitectureSchema
from app.terraform import generator as tf_gen
from app.terraform.execution import _enable_s3_bucket_force_destroy


def _make_arch(resources=None, connections=None, region="ap-south-1", application=None):
    data = {
        "version": "1.0",
        "provider": "aws",
        "region": region,
        "resources": resources or [],
        "connections": connections or [],
    }
    if application:
        data["application"] = application
    return ArchitectureSchema.model_validate(data)


class TestTerraformGenerator:

    def test_empty_architecture_generates_files(self):
        arch = _make_arch()
        result = tf_gen.generate(arch)
        assert result.error is None
        assert "provider" in result.files.providers_tf
        assert "required_version" in result.files.versions_tf
        assert "variable" in result.files.variables_tf

    def test_vpc_resource_generates_hcl(self):
        arch = _make_arch(resources=[{
            "id": "vpc-1",
            "type": "network",
            "provider_type": "aws_vpc",
            "name": "Main VPC",
            "properties": {"cidr_block": "10.0.0.0/16"},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'resource "aws_vpc"' in result.files.main_tf
        assert "10.0.0.0/16" in result.files.main_tf

    def test_ec2_resource_generates_hcl(self):
        arch = _make_arch(resources=[{
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "Web Server",
            "properties": {"instance_type": "t3.large"},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'resource "aws_instance"' in result.files.main_tf
        assert "t3.large" in result.files.main_tf

    def test_rds_generates_hcl(self):
        arch = _make_arch(resources=[{
            "id": "rds-1",
            "type": "database",
            "provider_type": "aws_rds_instance",
            "name": "App DB",
            "properties": {"instance_class": "db.t3.micro"},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'resource "aws_db_instance"' in result.files.main_tf
        assert "db.t3.micro" in result.files.main_tf
        assert 'resource "aws_db_subnet_group"' in result.files.main_tf
        assert "db_subnet_group_name" in result.files.main_tf

    def test_s3_generates_hcl(self):
        arch = _make_arch(resources=[{
            "id": "s3-1",
            "type": "storage",
            "provider_type": "aws_s3_bucket",
            "name": "App Bucket",
            "properties": {},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'resource "aws_s3_bucket"' in result.files.main_tf
        assert "force_destroy = true" in result.files.main_tf
        # Best practice: block public access always generated
        assert "block_public_acls" in result.files.main_tf

    def test_s3_destroy_enables_force_destroy_for_existing_config(self):
        main_tf = '''resource "aws_s3_bucket" "old_bucket" {
  bucket = "old-bucket"
}
'''

        updated = _enable_s3_bucket_force_destroy(main_tf)

        assert 'resource "aws_s3_bucket" "old_bucket" {' in updated
        assert "  force_destroy = true" in updated
        assert _enable_s3_bucket_force_destroy(updated) == updated

    def test_provider_region_in_variables(self):
        arch = _make_arch(region="us-east-1")
        result = tf_gen.generate(arch)
        assert "us-east-1" in result.files.variables_tf

    def test_application_image_in_variables(self):
        arch = _make_arch(application={
            "name": "demo-app",
            "container_image": "123456789012.dkr.ecr.ap-south-1.amazonaws.com/demo-app:v1",
        })
        result = tf_gen.generate(arch)
        assert "container_image" in result.files.variables_tf
        assert "123456789012" in result.files.variables_tf

    def test_infrastructure_only_no_application(self):
        """Infrastructure-only (no application metadata) still generates valid Terraform."""
        arch = _make_arch(resources=[{
            "id": "vpc-1",
            "type": "network",
            "provider_type": "aws_vpc",
            "name": "VPC",
            "properties": {},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert result.error is None
        assert "container_image" not in result.files.variables_tf

    def test_generator_is_deterministic(self):
        """Same input always produces same Terraform output."""
        arch = _make_arch(resources=[{
            "id": "vpc-1",
            "type": "network",
            "provider_type": "aws_vpc",
            "name": "Main VPC",
            "properties": {},
            "position": {"x": 0, "y": 0},
        }])
        result1 = tf_gen.generate(arch)
        result2 = tf_gen.generate(arch)
        assert result1.files.main_tf == result2.files.main_tf
        assert result1.files.variables_tf == result2.files.variables_tf

    def test_no_credentials_in_output(self):
        """Terraform output must never contain AWS credentials."""
        arch = _make_arch(resources=[{
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "Server",
            "properties": {"instance_type": "t3.medium"},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        all_content = (
            result.files.main_tf +
            result.files.variables_tf +
            result.files.providers_tf
        )
        # No hardcoded credentials
        assert "AKIA" not in all_content  # AWS access key prefix
        assert "aws_secret_access_key" not in all_content.lower()

    def test_no_terraform_apply(self):
        """No terraform apply — verified by checking generator doesn't call it."""
        # This is a structural test — the generator uses subprocess but only for fmt/validate
        import inspect
        from app.terraform import generator
        source = inspect.getsource(generator)
        assert "terraform apply" not in source
        assert '"apply"' not in source

    def test_versions_tf_content(self):
        arch = _make_arch()
        result = tf_gen.generate(arch)
        assert "required_version" in result.files.versions_tf
        assert "hashicorp/aws" in result.files.versions_tf
        assert "1.5" in result.files.versions_tf

    def test_security_group_hcl(self):
        arch = _make_arch(resources=[{
            "id": "sg-1",
            "type": "security",
            "provider_type": "aws_security_group",
            "name": "Web SG",
            "properties": {},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'resource "aws_security_group"' in result.files.main_tf

    def test_autoscaling_group_hcl(self):
        arch = _make_arch(resources=[{
            "id": "asg-1",
            "type": "scaling",
            "provider_type": "aws_autoscaling_group",
            "name": "App ASG",
            "properties": {"min_size": 2, "max_size": 5, "desired_capacity": 3},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'resource "aws_autoscaling_group"' in result.files.main_tf
        assert "min_size" in result.files.main_tf

    def test_ec2_with_docker_app_generates_user_data(self):
        arch = _make_arch(resources=[{
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "Web Server",
            "properties": {
                "instance_type": "t3.medium",
                "app_type": "docker",
                "docker_image": "nginx:alpine",
                "app_port": 80,
            },
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'resource "aws_instance"' in result.files.main_tf
        assert "user_data" in result.files.main_tf
        assert "docker run" in result.files.main_tf
        assert "nginx:alpine" in result.files.main_tf
        assert "output \"application_url\"" in result.files.outputs_tf

    def test_ec2_with_git_repo_generates_user_data(self):
        arch = _make_arch(resources=[{
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "Web Server",
            "properties": {
                "instance_type": "t3.medium",
                "app_type": "git",
                "git_repo": "https://github.com/example/node-app.git",
                "app_port": 80,
            },
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'resource "aws_instance"' in result.files.main_tf
        assert "user_data" in result.files.main_tf
        assert "git clone" in result.files.main_tf
        assert "https://github.com/example/node-app.git" in result.files.main_tf

    def test_global_application_propagates_to_ec2(self):
        arch = _make_arch(
            resources=[{
                "id": "ec2-1",
                "type": "compute",
                "provider_type": "aws_instance",
                "name": "Web Server",
                "properties": {"instance_type": "t3.medium"},
                "position": {"x": 0, "y": 0},
            }],
            application={
                "name": "demo-app",
                "container_image": "myorg/custom-api:v2",
            }
        )
        result = tf_gen.generate(arch)
        assert "user_data" in result.files.main_tf
        assert "myorg/custom-api:v2" in result.files.main_tf

    def test_s3_static_website_hosting(self):
        arch = _make_arch(resources=[{
            "id": "s3-web",
            "type": "storage",
            "provider_type": "aws_s3_bucket",
            "name": "Frontend Bucket",
            "properties": {"website_hosting": True, "index_document": "index.html"},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'aws_s3_bucket_website_configuration' in result.files.main_tf
        assert 'output "application_url"' in result.files.outputs_tf
        assert 'website_endpoint' in result.files.outputs_tf

    def test_lambda_function_url(self):
        arch = _make_arch(resources=[{
            "id": "lambda-api",
            "type": "compute",
            "provider_type": "aws_lambda_function",
            "name": "Api Function",
            "properties": {"enable_function_url": True, "runtime": "python3.12"},
            "position": {"x": 0, "y": 0},
        }])
        result = tf_gen.generate(arch)
        assert 'aws_lambda_function_url' in result.files.main_tf
        assert 'output "application_url"' in result.files.outputs_tf
        assert 'function_url' in result.files.outputs_tf
