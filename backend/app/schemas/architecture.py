from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from datetime import datetime


class PositionSchema(BaseModel):
    x: float
    y: float


class ResourceSchema(BaseModel):
    id: str
    type: str
    provider_type: str
    name: str
    properties: Dict[str, Any] = Field(default_factory=dict)
    position: PositionSchema


class ConnectionSchema(BaseModel):
    id: str
    from_: str = Field(alias="from")
    to: str
    relationship: str = "contains"

    class Config:
        populate_by_name = True


class ApplicationMetadata(BaseModel):
    """Optional application deployment metadata (container image or git repository)."""
    name: str
    container_image: Optional[str] = None  # e.g. nginx:alpine or 123456789012.dkr.ecr.ap-south-1.amazonaws.com/demo:v1
    git_repo: Optional[str] = None         # e.g. https://github.com/example/my-app.git
    app_port: Optional[int] = 80


class ArchitectureSchema(BaseModel):
    version: str = "1.0"
    provider: str = "aws"
    region: str = "ap-south-1"
    # Phase 2 extension: optional application metadata (backward-compatible)
    application: Optional[ApplicationMetadata] = None
    resources: List[ResourceSchema] = Field(default_factory=list)
    connections: List[ConnectionSchema] = Field(default_factory=list)


class ArchitectureCreateRequest(BaseModel):
    name: str
    architecture: ArchitectureSchema


class ArchitectureUpdateRequest(BaseModel):
    name: Optional[str] = None
    architecture: Optional[ArchitectureSchema] = None


class ArchitectureResponse(BaseModel):
    id: int
    project_id: int
    name: str
    provider: str
    region: str
    architecture_json: Dict[str, Any]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class ArchitectureRecord(BaseModel):
    id: Optional[int] = None
    project_id: Optional[int] = None
    name: str
    architecture_json: Dict[str, Any]
