from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.architecture import Architecture
from app.providers.aws import AWSProvider
from app.schemas.architecture import ArchitectureSchema, ArchitectureCreateRequest, ArchitectureUpdateRequest


class ArchitectureService:

    @staticmethod
    def _validate(architecture: ArchitectureSchema) -> Dict[str, Any]:
        errors: List[str] = []
        if architecture.provider != AWSProvider.name:
            errors.append("Only AWS is supported in Phase 1")
        if architecture.region not in AWSProvider.regions:
            errors.append(f"Unsupported AWS region: {architecture.region}")
        valid_types = set(AWSProvider.get_resource_types().keys())
        for resource in architecture.resources:
            if resource.type not in valid_types:
                errors.append(f"Unsupported resource type: {resource.type}")
        return {"valid": not errors, "errors": errors}

    @staticmethod
    def validate(architecture: ArchitectureSchema) -> Dict[str, Any]:
        return ArchitectureService._validate(architecture)

    @staticmethod
    def create(db: Session, project_id: int, data: ArchitectureCreateRequest) -> Dict[str, Any]:
        validation = ArchitectureService._validate(data.architecture)
        if not validation["valid"]:
            return {"ok": False, "errors": validation["errors"]}

        arch_dict = data.architecture.model_dump(by_alias=True)
        record = Architecture(
            project_id=project_id,
            name=data.name,
            provider=data.architecture.provider,
            region=data.architecture.region,
            architecture_json=arch_dict,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return {"ok": True, "record": record}

    @staticmethod
    def list_for_project(db: Session, project_id: int) -> List[Architecture]:
        return db.query(Architecture).filter(Architecture.project_id == project_id).order_by(Architecture.created_at.desc()).all()

    @staticmethod
    def list_all(db: Session) -> List[Architecture]:
        return db.query(Architecture).order_by(Architecture.created_at.desc()).all()

    @staticmethod
    def get(db: Session, architecture_id: int) -> Optional[Architecture]:
        return db.query(Architecture).filter(Architecture.id == architecture_id).first()

    @staticmethod
    def update(db: Session, architecture_id: int, data: ArchitectureUpdateRequest) -> Optional[Architecture]:
        record = db.query(Architecture).filter(Architecture.id == architecture_id).first()
        if not record:
            return None
        if data.name is not None:
            record.name = data.name
        if data.architecture is not None:
            validation = ArchitectureService._validate(data.architecture)
            if not validation["valid"]:
                return None
            record.architecture_json = data.architecture.model_dump(by_alias=True)
            record.provider = data.architecture.provider
            record.region = data.architecture.region
        db.commit()
        db.refresh(record)
        return record

    @staticmethod
    def delete(db: Session, architecture_id: int) -> bool:
        record = db.query(Architecture).filter(Architecture.id == architecture_id).first()
        if not record:
            return False
        db.delete(record)
        db.commit()
        return True

    @staticmethod
    def export(db: Session, architecture_id: int) -> Optional[Dict[str, Any]]:
        record = db.query(Architecture).filter(Architecture.id == architecture_id).first()
        if not record:
            return None
        return {
            "architecture_id": record.id,
            "project_id": record.project_id,
            "name": record.name,
            "exported_at": str(record.updated_at),
            "architecture": record.architecture_json,
        }
