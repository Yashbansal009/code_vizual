from typing import Any, Dict, List

from app.database.session import create_record, get_record, list_records
from app.providers.aws import AWSProvider
from app.schemas.architecture import ArchitectureSchema


class ArchitectureService:
    @staticmethod
    def validate_architecture(architecture: ArchitectureSchema) -> Dict[str, Any]:
        errors: List[str] = []
        if architecture.provider != AWSProvider.name:
            errors.append("Only AWS is supported in Phase 1")
        if architecture.region not in AWSProvider.regions:
            errors.append("Unsupported AWS region")
        for resource in architecture.resources:
            if resource.type not in AWSProvider.get_resource_types():
                errors.append(f"Unsupported resource type: {resource.type}")
        return {"valid": not errors, "errors": errors}

    @staticmethod
    def create_architecture(name: str, architecture: ArchitectureSchema) -> Dict[str, Any]:
        validation = ArchitectureService.validate_architecture(architecture)
        if not validation["valid"]:
            return {"ok": False, "errors": validation["errors"]}
        record = create_record(name, architecture.model_dump())
        return {"ok": True, "record": record}

    @staticmethod
    def get_architecture(record_id: int) -> Dict[str, Any]:
        record = get_record(record_id)
        if not record:
            return {"ok": False, "message": "Architecture not found"}
        return {"ok": True, "record": record}

    @staticmethod
    def list_architectures() -> List[Dict[str, Any]]:
        return list_records()
