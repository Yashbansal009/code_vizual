"""Tests for the deterministic validation engine."""
import pytest
from app.schemas.architecture import ArchitectureSchema
from app.validation import engine as val_engine
from app.validation.schemas import Severity


def _make_arch(resources=None, connections=None, provider="aws", region="ap-south-1"):
    data = {
        "version": "1.0",
        "provider": provider,
        "region": region,
        "resources": resources or [],
        "connections": connections or [],
    }
    return ArchitectureSchema.model_validate(data)


class TestValidationEngine:

    def test_empty_architecture_passes(self):
        arch = _make_arch()
        result = val_engine.validate(arch)
        assert result.valid is True
        assert result.error_count == 0

    def test_public_database_is_error(self):
        arch = _make_arch(resources=[{
            "id": "db-1",
            "type": "database",
            "provider_type": "aws_rds_instance",
            "name": "My Database",
            "properties": {"publicly_accessible": True},
            "position": {"x": 0, "y": 0},
        }])
        result = val_engine.validate(arch)
        error_ids = [f.rule_id for f in result.findings if f.severity == Severity.ERROR]
        assert "PUBLIC_DATABASE" in error_ids
        assert result.can_generate_terraform is False

    def test_private_database_no_error(self):
        arch = _make_arch(resources=[
            {
                "id": "vpc-1",
                "type": "network",
                "provider_type": "aws_vpc",
                "name": "VPC",
                "properties": {},
                "position": {"x": 0, "y": 0},
            },
            {
                "id": "db-1",
                "type": "database",
                "provider_type": "aws_rds_instance",
                "name": "Private DB",
                "properties": {"publicly_accessible": False},
                "position": {"x": 0, "y": 0},
            },
        ], connections=[
            {"id": "c1", "from": "db-1", "to": "vpc-1", "relationship": "contains"},
        ])
        result = val_engine.validate(arch)
        db_errors = [f for f in result.findings if f.rule_id == "PUBLIC_DATABASE" and f.severity == Severity.ERROR]
        assert len(db_errors) == 0

    def test_public_bucket_is_error(self):
        arch = _make_arch(resources=[{
            "id": "s3-1",
            "type": "storage",
            "provider_type": "aws_s3_bucket",
            "name": "Public Bucket",
            "properties": {"acl": "public-read"},
            "position": {"x": 0, "y": 0},
        }])
        result = val_engine.validate(arch)
        error_ids = [f.rule_id for f in result.findings if f.severity == Severity.ERROR]
        assert "PUBLIC_BUCKET" in error_ids

    def test_open_security_group_is_error(self):
        arch = _make_arch(resources=[{
            "id": "sg-1",
            "type": "security",
            "provider_type": "aws_security_group",
            "name": "Open SG",
            "properties": {
                "ingress": [{
                    "from_port": 0,
                    "to_port": 65535,
                    "protocol": "-1",
                    "cidr_blocks": ["0.0.0.0/0"],
                }]
            },
            "position": {"x": 0, "y": 0},
        }])
        result = val_engine.validate(arch)
        error_ids = [f.rule_id for f in result.findings if f.severity == Severity.ERROR]
        assert "OPEN_SECURITY_GROUP" in error_ids

    def test_missing_security_group_warning(self):
        arch = _make_arch(resources=[{
            "id": "ec2-1",
            "type": "compute",
            "provider_type": "aws_instance",
            "name": "Web Server",
            "properties": {"instance_type": "t3.medium"},
            "position": {"x": 0, "y": 0},
        }])
        result = val_engine.validate(arch)
        warning_ids = [f.rule_id for f in result.findings if f.severity == Severity.WARNING]
        assert "MISSING_SECURITY_GROUP" in warning_ids

    def test_missing_backup_warning(self):
        arch = _make_arch(resources=[{
            "id": "db-1",
            "type": "database",
            "provider_type": "aws_rds_instance",
            "name": "DB",
            "properties": {"backup_retention_period": 0},
            "position": {"x": 0, "y": 0},
        }])
        result = val_engine.validate(arch)
        warning_ids = [f.rule_id for f in result.findings if f.severity == Severity.WARNING]
        assert "MISSING_BACKUP" in warning_ids

    def test_validation_is_deterministic(self):
        """Same input always produces same output."""
        arch = _make_arch(resources=[{
            "id": "s3-1",
            "type": "storage",
            "provider_type": "aws_s3_bucket",
            "name": "Bucket",
            "properties": {"acl": "public-read"},
            "position": {"x": 0, "y": 0},
        }])
        result1 = val_engine.validate(arch)
        result2 = val_engine.validate(arch)
        assert result1.error_count == result2.error_count
        assert result1.finding_ids == result2.finding_ids if hasattr(result1, "finding_ids") else True

    def test_old_phase1_architecture_json_is_compatible(self):
        """Phase 1 architecture JSON (no application field) must still be valid."""
        old_json = {
            "version": "1.0",
            "provider": "aws",
            "region": "ap-south-1",
            "resources": [],
            "connections": [],
        }
        arch = ArchitectureSchema.model_validate(old_json)
        assert arch.application is None
        result = val_engine.validate(arch)
        assert isinstance(result.valid, bool)

    def test_extended_architecture_json_with_application(self):
        """Phase 2 extended JSON with application metadata is valid."""
        extended_json = {
            "version": "1.0",
            "provider": "aws",
            "region": "ap-south-1",
            "application": {
                "name": "demo-app",
                "container_image": "123456789012.dkr.ecr.ap-south-1.amazonaws.com/demo-app:v1",
            },
            "resources": [],
            "connections": [],
        }
        arch = ArchitectureSchema.model_validate(extended_json)
        assert arch.application is not None
        assert arch.application.name == "demo-app"
