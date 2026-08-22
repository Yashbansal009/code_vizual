"""Unit tests for Phase 3 Deployment endpoints and AWS credential resolution."""
import pytest
import os
from unittest.mock import patch, MagicMock
from app.api.deployments import _get_aws_credentials


def test_get_aws_credentials_user_supplied_headers():
    """Verify that user-supplied request headers take priority (BYOC)."""
    with patch.dict(os.environ, {
        "AWS_ACCESS_KEY_ID": "SERVER_ENV_KEY",
        "AWS_SECRET_ACCESS_KEY": "SERVER_ENV_SECRET",
        "AWS_DEFAULT_REGION": "us-west-2"
    }):
        creds = _get_aws_credentials(
            x_aws_access_key_id="USER_KEY_123",
            x_aws_secret_access_key="USER_SECRET_456",
            x_aws_region="ap-south-1",
            x_aws_session_token="USER_TOKEN_789"
        )
        assert creds is not None
        assert creds["AWS_ACCESS_KEY_ID"] == "USER_KEY_123"
        assert creds["AWS_SECRET_ACCESS_KEY"] == "USER_SECRET_456"
        assert creds["AWS_DEFAULT_REGION"] == "ap-south-1"
        assert creds["AWS_SESSION_TOKEN"] == "USER_TOKEN_789"


def test_get_aws_credentials_server_env_fallback():
    """Verify fallback to server .env if no user headers are supplied."""
    with patch.dict(os.environ, {
        "AWS_ACCESS_KEY_ID": "DEMO_SERVER_KEY",
        "AWS_SECRET_ACCESS_KEY": "DEMO_SERVER_SECRET",
        "AWS_DEFAULT_REGION": "ap-south-1"
    }):
        creds = _get_aws_credentials()
        assert creds is not None
        assert creds["AWS_ACCESS_KEY_ID"] == "DEMO_SERVER_KEY"
        assert creds["AWS_SECRET_ACCESS_KEY"] == "DEMO_SERVER_SECRET"
        assert creds["AWS_DEFAULT_REGION"] == "ap-south-1"
        assert "AWS_SESSION_TOKEN" not in creds


def test_get_aws_credentials_none_configured():
    """Verify returns None if neither user headers nor server env are set."""
    with patch.dict(os.environ, {}, clear=True):
        creds = _get_aws_credentials()
        assert creds is None
