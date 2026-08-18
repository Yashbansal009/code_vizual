"""Terraform generation schemas."""
from typing import Dict, Optional
from pydantic import BaseModel


class TerraformFiles(BaseModel):
    """The set of generated Terraform files."""
    main_tf: str = ""
    variables_tf: str = ""
    outputs_tf: str = ""
    providers_tf: str = ""
    versions_tf: str = ""


class TerraformResult(BaseModel):
    """Result of Terraform generation + optional fmt/validate."""
    architecture_id: Optional[int] = None
    files: TerraformFiles = TerraformFiles()
    formatted: bool = False          # Whether terraform fmt was applied
    validated: bool = False          # Whether terraform validate passed
    validation_output: str = ""      # Output from terraform validate
    terraform_available: bool = False  # Whether Terraform CLI was found
    error: Optional[str] = None
