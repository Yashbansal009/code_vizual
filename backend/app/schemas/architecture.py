from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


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



class ArchitectureSchema(BaseModel):
    version: str = "1.0"
    provider: str = "aws"
    region: str = "ap-south-1"
    resources: List[ResourceSchema] = Field(default_factory=list)
    connections: List[ConnectionSchema] = Field(default_factory=list)


class ArchitectureCreateRequest(BaseModel):
    name: str
    architecture: ArchitectureSchema


class ArchitectureRecord(BaseModel):
    id: Optional[int] = None
    name: str
    architecture_json: Dict[str, Any]
