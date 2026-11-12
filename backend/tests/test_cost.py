"""Tests for the deterministic cost estimation engine."""
import pytest
from app.schemas.architecture import ArchitectureSchema
from app.cost import engine as cost_engine


def _make_arch(resources=None, region="ap-south-1"):
    return ArchitectureSchema.model_validate({
        "version": "1.0",
        "provider": "aws",
        "region": region,
        "resources": resources or [],
        "connections": [],
    })


class TestCostEngine:

    def test_empty_architecture_zero_cost(self):
        arch = _make_arch()
        result = cost_engine.estimate(arch)
        assert result.monthly_estimate == 0.0
        assert result.provider == "aws"
        assert result.currency == "USD"

    def test_ec2_instance_has_cost(self):
        arch = _make_arch(resources=[{
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "Web Server",
            "properties": {"instance_type": "t3.medium"},
            "position": {"x": 0, "y": 0},
        }])
        result = cost_engine.estimate(arch)
        assert result.monthly_estimate > 0
        assert result.resources[0].category == "compute"
        assert result.resources[0].monthly_cost_usd > 0

    def test_basic_app_estimate_uses_current_us_east_rates(self):
        arch = _make_arch(resources=[
            {
                "id": "ec2-1",
                "type": "compute",
                "provider_type": "aws_instance",
                "name": "Web Server",
                "properties": {"instance_type": "t3.micro"},
                "position": {"x": 0, "y": 0},
            },
            {
                "id": "rds-1",
                "type": "database",
                "provider_type": "aws_rds_instance",
                "name": "Database",
                "properties": {
                    "instance_class": "db.t3.micro",
                    "allocated_storage": 20,
                    "multi_az": False,
                },
                "position": {"x": 0, "y": 0},
            },
        ], region="us-east-1")

        result = cost_engine.estimate(arch)

        assert result.resources[0].monthly_cost_usd == 7.59
        assert result.resources[1].monthly_cost_usd == 15.44
        assert result.monthly_estimate == 23.03

    def test_s3_bucket_has_cost(self):
        arch = _make_arch(resources=[{
            "id": "s3-1",
            "type": "storage",
            "provider_type": "aws_s3_bucket",
            "name": "My Bucket",
            "properties": {"storage_gb": 100},
            "position": {"x": 0, "y": 0},
        }])
        result = cost_engine.estimate(arch)
        assert result.monthly_estimate > 0
        assert result.resources[0].category == "storage"

    def test_vpc_is_free(self):
        arch = _make_arch(resources=[{
            "id": "vpc-1",
            "type": "network",
            "provider_type": "aws_vpc",
            "name": "Main VPC",
            "properties": {},
            "position": {"x": 0, "y": 0},
        }])
        result = cost_engine.estimate(arch)
        assert result.monthly_estimate == 0.0

    def test_iam_is_free(self):
        arch = _make_arch(resources=[{
            "id": "iam-1",
            "type": "identity",
            "provider_type": "aws_iam_role",
            "name": "App Role",
            "properties": {},
            "position": {"x": 0, "y": 0},
        }])
        result = cost_engine.estimate(arch)
        assert result.monthly_estimate == 0.0

    def test_rds_instance_has_cost(self):
        arch = _make_arch(resources=[{
            "id": "rds-1",
            "type": "database",
            "provider_type": "aws_rds_instance",
            "name": "Production DB",
            "properties": {"instance_class": "db.t3.medium"},
            "position": {"x": 0, "y": 0},
        }])
        result = cost_engine.estimate(arch)
        assert result.monthly_estimate > 0
        assert result.resources[0].category == "database"

    def test_cost_includes_disclaimer(self):
        arch = _make_arch()
        result = cost_engine.estimate(arch)
        assert "estimate" in result.disclaimer.lower()

    def test_categories_aggregated(self):
        arch = _make_arch(resources=[
            {
                "id": "ec2-1",
                "type": "compute",
                "provider_type": "aws_instance",
                "name": "Server",
                "properties": {"instance_type": "t3.medium"},
                "position": {"x": 0, "y": 0},
            },
            {
                "id": "s3-1",
                "type": "storage",
                "provider_type": "aws_s3_bucket",
                "name": "Bucket",
                "properties": {},
                "position": {"x": 0, "y": 0},
            },
        ])
        result = cost_engine.estimate(arch)
        assert "compute" in result.categories
        assert "storage" in result.categories

    def test_multi_az_rds_costs_more(self):
        single_az = _make_arch(resources=[{
            "id": "db-1",
            "type": "database",
            "provider_type": "aws_rds_instance",
            "name": "DB",
            "properties": {"instance_class": "db.t3.medium", "multi_az": False},
            "position": {"x": 0, "y": 0},
        }])
        multi_az = _make_arch(resources=[{
            "id": "db-1",
            "type": "database",
            "provider_type": "aws_rds_instance",
            "name": "DB",
            "properties": {"instance_class": "db.t3.medium", "multi_az": True},
            "position": {"x": 0, "y": 0},
        }])
        single_cost = cost_engine.estimate(single_az).monthly_estimate
        multi_cost = cost_engine.estimate(multi_az).monthly_estimate
        assert multi_cost > single_cost

    def test_different_regions(self):
        arch_india = _make_arch(resources=[{
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "Server",
            "properties": {"instance_type": "t3.medium"},
            "position": {"x": 0, "y": 0},
        }], region="ap-south-1")
        arch_us = _make_arch(resources=[{
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "Server",
            "properties": {"instance_type": "t3.medium"},
            "position": {"x": 0, "y": 0},
        }], region="us-east-1")
        # Both should have costs (different values per region)
        assert cost_engine.estimate(arch_india).monthly_estimate > 0
        assert cost_engine.estimate(arch_us).monthly_estimate > 0
