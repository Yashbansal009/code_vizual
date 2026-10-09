from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, func, JSON
from sqlalchemy.orm import relationship
from app.database.session import Base


class Architecture(Base):
    __tablename__ = "architectures"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    provider = Column(String(50), nullable=False, default="aws")
    region = Column(String(100), nullable=False, default="ap-south-1")
    architecture_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    project = relationship("Project", backref="architectures")
    deployments = relationship("Deployment", back_populates="architecture", cascade="all, delete-orphan",
                               foreign_keys="Deployment.architecture_id")
    terraform_generations = relationship("TerraformGeneration", back_populates="architecture",
                                         cascade="all, delete-orphan",
                                         foreign_keys="TerraformGeneration.architecture_id")
