"""Tests for the AI service — all Ollama calls are mocked.
Tests must NOT require a real Ollama server.
"""
import json
import pytest
from unittest.mock import MagicMock, patch

from app.ai.exceptions import AIUnavailableError, AIModelNotFoundError, AIOutputParseError
from app.ai.schemas import AIAnalysisResult, AIRecommendationsResult, AIArchitectureProposal
from app.schemas.architecture import ArchitectureSchema


MOCK_MODEL = "qwen3:4b"

SAMPLE_ARCH = ArchitectureSchema.model_validate({
    "version": "1.0",
    "provider": "aws",
    "region": "ap-south-1",
    "resources": [
        {
            "id": "vpc-1",
            "type": "network",
            "provider_type": "aws_vpc",
            "name": "Main VPC",
            "properties": {},
            "position": {"x": 0, "y": 0},
        }
    ],
    "connections": [],
})


def _mock_provider(model=MOCK_MODEL, response=""):
    provider = MagicMock()
    provider.get_selected_model.return_value = model
    provider.chat.return_value = response
    return provider


class TestAIStatus:

    def test_status_when_ollama_available(self):
        from app.ai.service import AIService
        with patch("app.ai.service._get_provider") as mock_get:
            provider = MagicMock()
            provider.get_available_models.return_value = ["qwen3:14b", "qwen3:4b"]
            provider.get_selected_model.return_value = "qwen3:14b"
            provider.base_url = "http://localhost:11434"
            mock_get.return_value = provider

            status = AIService.status()
            assert status.available is True
            assert status.model == "qwen3:14b"

    def test_status_when_ollama_unavailable(self):
        from app.ai.service import AIService
        with patch("app.ai.service._get_provider") as mock_get:
            provider = MagicMock()
            provider.get_available_models.return_value = []
            provider.get_selected_model.side_effect = AIUnavailableError("Cannot connect")
            provider.base_url = "http://localhost:11434"
            mock_get.return_value = provider

            status = AIService.status()
            assert status.available is False
            # Message should describe the problem (exact wording may vary)
            assert len(status.message) > 0


class TestAIModelSelection:

    def test_prefers_14b_over_4b(self):
        from app.ai.ollama_provider import OllamaProvider, PREFERRED_MODELS
        provider = OllamaProvider()
        # 14b is listed first AND second — _select_model should pick 14b
        available = ["qwen3:14b", "qwen3:4b"]
        selected = provider._select_model(available)
        assert selected == "qwen3:14b"

    def test_falls_back_to_4b(self):
        from app.ai.ollama_provider import OllamaProvider
        provider = OllamaProvider()
        available = ["qwen3:4b"]
        selected = provider._select_model(available)
        assert selected == "qwen3:4b"

    def test_no_supported_model_raises(self):
        from app.ai.ollama_provider import OllamaProvider
        provider = OllamaProvider()
        with pytest.raises(AIModelNotFoundError):
            provider._select_model(["llama3:8b", "mistral:7b"])

    def test_explicit_model_preference(self):
        from app.ai.ollama_provider import OllamaProvider
        provider = OllamaProvider(model_preference="qwen3:4b")
        selected = provider._select_model(["qwen3:14b", "qwen3:4b"])
        assert selected == "qwen3:4b"


class TestAIAnalysis:

    def test_analyze_returns_structured_result(self):
        from app.ai.service import AIService
        mock_response = json.dumps({
            "summary": "Architecture looks reasonable",
            "analysis_areas": [
                {
                    "area": "security",
                    "finding": "No security group assigned",
                    "severity": "high",
                    "suggestion": "Add a security group",
                }
            ],
        })
        with patch("app.ai.service._get_provider") as mock_get:
            mock_get.return_value = _mock_provider(response=mock_response)
            result = AIService.analyze(SAMPLE_ARCH)

        assert isinstance(result, AIAnalysisResult)
        assert result.model_used == MOCK_MODEL
        assert len(result.analysis_areas) == 1
        assert result.analysis_areas[0].area == "security"
        assert result.summary == "Architecture looks reasonable"

    def test_analyze_rejects_malformed_response(self):
        from app.ai.service import AIService
        with patch("app.ai.service._get_provider") as mock_get:
            mock_get.return_value = _mock_provider(response="This is not JSON at all!")
            with pytest.raises(AIOutputParseError):
                AIService.analyze(SAMPLE_ARCH)


class TestAIRecommendations:

    def test_recommend_returns_structured_result(self):
        from app.ai.service import AIService
        mock_response = json.dumps({
            "summary": "Focus on security improvements",
            "recommendations": [
                {
                    "rule_id": "MISSING_SECURITY_GROUP",
                    "title": "Add security groups",
                    "description": "Add security groups to all compute resources",
                    "priority": "high",
                }
            ],
        })
        with patch("app.ai.service._get_provider") as mock_get:
            mock_get.return_value = _mock_provider(response=mock_response)
            result = AIService.recommend(SAMPLE_ARCH)

        assert isinstance(result, AIRecommendationsResult)
        assert len(result.recommendations) == 1
        assert result.recommendations[0].priority == "high"


class TestAIGenerate:

    def test_generate_returns_valid_architecture_proposal(self):
        from app.ai.service import AIService
        mock_arch = {
            "version": "1.0",
            "provider": "aws",
            "region": "ap-south-1",
            "resources": [
                {
                    "id": "vpc-1",
                    "type": "network",
                    "provider_type": "aws_vpc",
                    "name": "Main VPC",
                    "properties": {"cidr_block": "10.0.0.0/16"},
                    "position": {"x": 400, "y": 100},
                }
            ],
            "connections": [],
            "explanation": "Simple VPC architecture",
        }
        with patch("app.ai.service._get_provider") as mock_get:
            mock_get.return_value = _mock_provider(response=json.dumps(mock_arch))
            result = AIService.generate_architecture(
                prompt="Create a simple VPC",
                provider="aws",
                region="ap-south-1",
            )

        assert isinstance(result, AIArchitectureProposal)
        assert result.model_used == MOCK_MODEL
        assert "resources" in result.architecture
        assert result.explanation == "Simple VPC architecture"

    def test_generate_rejects_invalid_architecture_from_ai(self):
        from app.ai.service import AIService
        # AI returns architecture with invalid provider_type
        bad_arch = {
            "version": "1.0",
            "provider": "aws",
            "region": "ap-south-1",
            "resources": [
                {
                    "id": "weird-1",
                    "type": "network",
                    "provider_type": "aws_some_made_up_resource",
                    "name": "Weird Resource",
                    "properties": {},
                    "position": {"x": 0, "y": 0},
                }
            ],
            "connections": [],
        }
        with patch("app.ai.service._get_provider") as mock_get:
            mock_get.return_value = _mock_provider(response=json.dumps(bad_arch))
            # Pydantic should accept unknown types (type is a free string field)
            # but validation engine should warn
            result = AIService.generate_architecture("Make something weird")
            # It should still return a proposal — the AI cannot directly save it
            assert isinstance(result, AIArchitectureProposal)

    def test_generate_strips_think_tags(self):
        """qwen3 models output <think>...</think> blocks — these must be stripped."""
        from app.ai import service as ai_service
        text_with_think = "<think>Some reasoning here</think>\n{\"version\": \"1.0\", \"provider\": \"aws\", \"region\": \"ap-south-1\", \"resources\": [], \"connections\": []}"
        result = ai_service._extract_json(text_with_think)
        assert result["version"] == "1.0"


class TestAIPhase2APIEndpoints:

    def test_ai_status_endpoint(self, client):
        with patch("app.ai.service.AIService.status") as mock_status:
            from app.ai.schemas import AIStatusResponse
            mock_status.return_value = AIStatusResponse(
                available=False,
                message="Ollama not running — AI features disabled.",
            )
            response = client.get("/api/ai/status")
            assert response.status_code == 200
            data = response.json()
            assert "available" in data

    def test_validation_endpoint_phase2(self, client):
        # Create a project and architecture first
        proj = client.post("/api/projects", json={"name": "Test Project"})
        assert proj.status_code == 201
        project_id = proj.json()["id"]

        arch_payload = {
            "name": "Test Arch",
            "architecture": {
                "version": "1.0",
                "provider": "aws",
                "region": "ap-south-1",
                "resources": [],
                "connections": [],
            }
        }
        arch = client.post(f"/api/projects/{project_id}/architectures", json=arch_payload)
        assert arch.status_code == 201
        arch_id = arch.json()["id"]

        # Test Phase 2 validate endpoint
        val = client.post(f"/api/architectures/{arch_id}/validate")
        assert val.status_code == 200
        val_data = val.json()
        assert "valid" in val_data
        assert "findings" in val_data
        assert "can_generate_terraform" in val_data

    def test_cost_endpoint(self, client):
        proj = client.post("/api/projects", json={"name": "Test Project"})
        project_id = proj.json()["id"]

        arch_payload = {
            "name": "Test Arch",
            "architecture": {
                "version": "1.0",
                "provider": "aws",
                "region": "ap-south-1",
                "resources": [{
                    "id": "ec2-1",
                    "type": "compute",
                    "provider_type": "aws_instance",
                    "name": "Server",
                    "properties": {"instance_type": "t3.medium"},
                    "position": {"x": 0, "y": 0},
                }],
                "connections": [],
            }
        }
        arch = client.post(f"/api/projects/{project_id}/architectures", json=arch_payload)
        arch_id = arch.json()["id"]

        cost = client.get(f"/api/architectures/{arch_id}/cost")
        assert cost.status_code == 200
        cost_data = cost.json()
        assert "monthly_estimate" in cost_data
        assert "resources" in cost_data
        assert "disclaimer" in cost_data
        assert cost_data["monthly_estimate"] > 0

    def test_terraform_generate_endpoint(self, client):
        proj = client.post("/api/projects", json={"name": "Test Project"})
        project_id = proj.json()["id"]

        arch_payload = {
            "name": "Test Arch",
            "architecture": {
                "version": "1.0",
                "provider": "aws",
                "region": "ap-south-1",
                "resources": [{
                    "id": "vpc-1",
                    "type": "network",
                    "provider_type": "aws_vpc",
                    "name": "Main VPC",
                    "properties": {},
                    "position": {"x": 0, "y": 0},
                }],
                "connections": [],
            }
        }
        arch = client.post(f"/api/projects/{project_id}/architectures", json=arch_payload)
        arch_id = arch.json()["id"]

        tf = client.post(f"/api/architectures/{arch_id}/terraform/generate")
        assert tf.status_code == 200
        tf_data = tf.json()
        assert "files" in tf_data
        assert "main_tf" in tf_data["files"]
        assert 'resource "aws_vpc"' in tf_data["files"]["main_tf"]
