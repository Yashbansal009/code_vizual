from typing import List, Optional
from sqlalchemy.orm import Session
from app.models.project import Project
from app.schemas.project import ProjectCreate


class ProjectService:

    @staticmethod
    def create(db: Session, data: ProjectCreate) -> Project:
        project = Project(name=data.name, description=data.description or "")
        db.add(project)
        db.commit()
        db.refresh(project)
        return project

    @staticmethod
    def list_all(db: Session) -> List[Project]:
        return db.query(Project).order_by(Project.created_at.desc()).all()

    @staticmethod
    def get(db: Session, project_id: int) -> Optional[Project]:
        return db.query(Project).filter(Project.id == project_id).first()

    @staticmethod
    def delete(db: Session, project_id: int) -> bool:
        project = db.query(Project).filter(Project.id == project_id).first()
        if not project:
            return False
        db.delete(project)
        db.commit()
        return True
