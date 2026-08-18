"""AI service schemas — structured inputs/outputs for all AI operations."""
from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class AIAnalysisArea(BaseModel):
    area: str          # e.g. "security", "reliability"
    finding: str       # Natural language description
    severity: str      # "high", "medium", "low", "info"
    suggestion: str    # What to do about it


class AIAnalysisResult(BaseModel):
    model_used: str
    analysis_areas: List[AIAnalysisArea] = []
    summary: str = ""
    raw_response: Optional[str] = None


class AIRecommendation(BaseModel):
    rule_id: Optional[str] = None    # Link to validation finding if applicable
    title: str
    description: str
    priority: str = "medium"         # "high", "medium", "low"


class AIRecommendationsResult(BaseModel):
    model_used: str
    recommendations: List[AIRecommendation] = []
    summary: str = ""


class AIArchitectureProposal(BaseModel):
    """Proposed architecture from natural-language generation.
    The user must explicitly accept before any state changes.
    """
    model_used: str
    prompt: str
    architecture: Dict[str, Any]     # Raw architecture dict (validated by caller)
    explanation: str = ""
    warnings: List[str] = []


class AIStatusResponse(BaseModel):
    available: bool
    model: Optional[str] = None
    models_found: List[str] = []
    message: str = ""
