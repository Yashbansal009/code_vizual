"""Validate EC2 application settings used by the generated bootstrap script."""
import re
from typing import List

from app.schemas.architecture import ArchitectureSchema
from app.validation.schemas import Severity, ValidationFinding

RULE_ID = "EC2_APPLICATION_SOURCE"


def check(architecture: ArchitectureSchema) -> List[ValidationFinding]:
    findings: List[ValidationFinding] = []
    resources_by_id = {resource.id: resource for resource in architecture.resources}
    ec2_ids_with_load_balancer = set()

    for connection in architecture.connections:
        source = resources_by_id.get(connection.from_)
        target = resources_by_id.get(connection.to)
        if not source or not target:
            continue
        if source.provider_type == "aws_lb" and target.provider_type in {"aws_instance", "aws_autoscaling_group"}:
            ec2_ids_with_load_balancer.add(target.id)
        elif target.provider_type == "aws_lb" and source.provider_type in {"aws_instance", "aws_autoscaling_group"}:
            ec2_ids_with_load_balancer.add(source.id)

    for resource in architecture.resources:
        if resource.provider_type not in {"aws_instance", "aws_autoscaling_group"}:
            continue

        properties = resource.properties or {}
        app_metadata = architecture.application
        image = str(
            properties.get("docker_image")
            or properties.get("container_image")
            or (app_metadata.container_image if app_metadata else "")
            or ""
        ).strip()
        git_repo = (
            properties.get("git_repo_url")
            or properties.get("git_repo")
            or (app_metadata.git_repo if app_metadata else "")
        )
        startup_script = str(properties.get("startup_script") or properties.get("user_data") or "").strip()
        source = str(properties.get("deployment_source") or properties.get("app_type") or "").strip().lower()
        # Older architectures may store only the image/repository/script. Infer
        # the source the Terraform generator will actually use for those.
        if source in {"", "none"}:
            if image:
                source = "docker"
            elif git_repo:
                source = "git"
            elif startup_script:
                source = "script"
            else:
                source = "none"
        message = None
        if source != "none":
            app_port = properties.get("app_port") or (app_metadata.app_port if app_metadata else None) or 80
            try:
                if not 1 <= int(app_port) <= 65535:
                    raise ValueError
            except (TypeError, ValueError):
                message = "Application Port must be a number from 1 to 65535."

            if source == "docker" and not message:
                container_port = properties.get("container_port") or properties.get("docker_port") or app_port
                try:
                    if not 1 <= int(container_port) <= 65535:
                        raise ValueError
                except (TypeError, ValueError):
                    message = "Container Port must be a number from 1 to 65535."

        if source == "docker" and not message:
            if not image:
                message = "Select a Docker image from a container registry before deploying this EC2 instance."
            elif re.fullmatch(r"sha256:[0-9a-f]{64}", image, re.IGNORECASE):
                message = (
                    "This is a local Docker image ID. EC2 cannot pull images stored only on your computer; "
                    "publish it to a registry and use its repository:tag reference."
                )
        elif source == "git" and not git_repo and not message:
            message = "Add a Git repository URL before deploying this EC2 instance."
        elif source == "script" and not startup_script and not message:
            message = "Add a startup script before deploying this EC2 instance."

        if message:
            findings.append(ValidationFinding(
                rule_id=RULE_ID,
                severity=Severity.ERROR,
                title="EC2 application cannot be started",
                description=f"Resource '{resource.name}': {message}",
                resource_id=resource.id,
                resource_name=resource.name,
            ))
        elif source == "none" and resource.id in ec2_ids_with_load_balancer:
            findings.append(ValidationFinding(
                rule_id=RULE_ID,
                severity=Severity.WARNING,
                title="Load balancer target has no application startup source",
                description=(
                    f"Resource '{resource.name}' is connected to a load balancer but has no Docker image, "
                    "Git repository, or startup script. The target may remain unhealthy and return 502."
                ),
                resource_id=resource.id,
                resource_name=resource.name,
            ))

    return findings
