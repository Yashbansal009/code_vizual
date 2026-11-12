"""AI Service — orchestrates all AI operations.

Uses OllamaProvider. All structured outputs are Pydantic-validated.
AI never directly modifies the database.
AI is not the source of truth for validation, cost, or Terraform.
"""
import json
import os
import re
from pathlib import Path
from typing import Optional

from app.ai.ollama_provider import OllamaProvider
from app.ai.exceptions import AIUnavailableError, AIModelNotFoundError, AIOutputParseError
from app.ai.schemas import (
    AIAnalysisResult, AIAnalysisArea,
    AIRecommendationsResult, AIRecommendation,
    AIArchitectureProposal, AIStatusResponse,
)
from app.schemas.architecture import ArchitectureSchema
from app.validation.schemas import ValidationResult

_PROMPTS_DIR = Path(__file__).parent / "prompts"


def _load_prompt(filename: str) -> str:
    return (_PROMPTS_DIR / filename).read_text(encoding="utf-8")


def _extract_json(text: str) -> dict:
    """Extract JSON from LLM response, stripping markdown fences if present."""
    # Remove <think>...</think> blocks (qwen3 thinking mode)
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()

    # Try direct parse
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass

    # Strip markdown code fences
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        try:
            return json.loads(fence_match.group(1).strip())
        except json.JSONDecodeError:
            pass

    # Find first { ... } block
    brace_match = re.search(r"\{[\s\S]*\}", text)
    if brace_match:
        try:
            return json.loads(brace_match.group(0))
        except json.JSONDecodeError:
            pass

    raise AIOutputParseError(f"Could not extract JSON from AI response. Raw: {text[:500]}")


def _get_provider() -> OllamaProvider:
    return OllamaProvider()


class AIService:

    @staticmethod
    def status() -> AIStatusResponse:
        """Check if Ollama is available and which model will be used."""
        provider = _get_provider()
        try:
            models = provider.get_available_models()
            if not models:
                return AIStatusResponse(
                    available=False,
                    models_found=[],
                    message=f"Ollama is running at {provider.base_url} but no models are installed. "
                            f"Run: ollama pull llama3:8b (or mistral / qwen2.5)",
                )
            model = provider.get_selected_model()
            return AIStatusResponse(
                available=True,
                model=model,
                models_found=models,
                message=f"AI ready using model: {model}",
            )
        except AIUnavailableError as e:
            return AIStatusResponse(
                available=False,
                message=str(e) + f" — AI features disabled. Start Ollama to enable.",
            )
        except AIModelNotFoundError as e:
            return AIStatusResponse(
                available=False,
                models_found=provider.get_available_models(),
                message=str(e),
            )

    @staticmethod
    def analyze(
        architecture: ArchitectureSchema,
        validation_result: Optional[ValidationResult] = None,
    ) -> AIAnalysisResult:
        """AI-assisted architecture analysis (security, reliability, etc.)."""
        provider = _get_provider()
        model = provider.get_selected_model()

        arch_json = architecture.model_dump(by_alias=True, exclude_none=True)
        validation_json = (
            validation_result.model_dump() if validation_result else {"findings": []}
        )

        prompt_template = _load_prompt("architecture_analysis.txt")
        prompt = prompt_template.format(
            architecture_json=json.dumps(arch_json, indent=2),
            validation_findings=json.dumps(validation_json, indent=2),
        )

        raw = provider.chat(prompt, temperature=0.2)
        try:
            data = _extract_json(raw)
            areas = [
                AIAnalysisArea(**a) for a in data.get("analysis_areas", [])
            ]
            return AIAnalysisResult(
                model_used=model,
                analysis_areas=areas,
                summary=data.get("summary", ""),
                raw_response=raw,
            )
        except Exception as exc:
            raise AIOutputParseError(f"Failed to parse analysis response: {exc}")

    @staticmethod
    def recommend(
        architecture: ArchitectureSchema,
        validation_result: Optional[ValidationResult] = None,
    ) -> AIRecommendationsResult:
        """Generate AI recommendations combining validation findings with AI insight."""
        provider = _get_provider()
        model = provider.get_selected_model()

        resource_summary = [
            {"name": r.name, "type": r.provider_type}
            for r in architecture.resources
        ]
        validation_findings = (
            [f.model_dump() for f in validation_result.findings]
            if validation_result else []
        )

        prompt_template = _load_prompt("recommendations.txt")
        prompt = prompt_template.format(
            provider=architecture.provider,
            region=architecture.region,
            resource_summary=json.dumps(resource_summary, indent=2),
            validation_findings=json.dumps(validation_findings, indent=2),
        )

        raw = provider.chat(prompt, temperature=0.15)
        try:
            data = _extract_json(raw)
            recs = [
                AIRecommendation(**r) for r in data.get("recommendations", [])
            ]
            return AIRecommendationsResult(
                model_used=model,
                recommendations=recs,
                summary=data.get("summary", ""),
            )
        except Exception as exc:
            raise AIOutputParseError(f"Failed to parse recommendations: {exc}")

    @staticmethod
    def generate_architecture(
        prompt: str,
        provider: str = "aws",
        region: str = "ap-south-1",
    ) -> AIArchitectureProposal:
        """Generate an architecture proposal from natural language.

        The AI produces a PROPOSAL only.
        The caller must NOT apply it without user review and explicit acceptance.
        The AI does NOT directly modify the database.
        """
        ai_provider = _get_provider()
        model = ai_provider.get_selected_model()

        prompt_template = _load_prompt("architecture_generation.txt")
        full_prompt = prompt_template.format(
            provider=provider,
            region=region,
            prompt=prompt,
        )

        raw = ai_provider.chat(full_prompt, temperature=0.1)
        try:
            data = _extract_json(raw)
        except AIOutputParseError as exc:
            raise AIOutputParseError(f"AI generated invalid output: {exc}")

        explanation = data.pop("explanation", "")
        warnings = []

        # Validate the proposed architecture using the existing Pydantic schema
        try:
            arch = ArchitectureSchema.model_validate(data)
            arch_dict = arch.model_dump(by_alias=True, exclude_none=True)
        except Exception as exc:
            raise AIOutputParseError(
                f"AI generated architecture failed Pydantic validation: {exc}"
            )

        # Run deterministic validation and collect warnings
        from app.validation import engine as val_engine
        val_result = val_engine.validate(arch)
        for finding in val_result.findings:
            if finding.severity.value in ("error", "warning"):
                warnings.append(f"[{finding.severity.value.upper()}] {finding.title}: {finding.description}")

        return AIArchitectureProposal(
            model_used=model,
            prompt=prompt,
            architecture=arch_dict,
            explanation=explanation,
            warnings=warnings,
        )
