from fastapi import APIRouter
from app.providers.aws import AWSProvider

router = APIRouter(prefix="/providers", tags=["providers"])


@router.get("")
def list_providers():
    return [
        {
            "name": AWSProvider.name,
            "display_name": "Amazon Web Services",
            "default_region": AWSProvider.get_default_region(),
        }
    ]


@router.get("/{provider}/regions")
def get_regions(provider: str):
    if provider != AWSProvider.name:
        return {"error": f"Unknown provider: {provider}"}
    return {"provider": provider, "regions": AWSProvider.regions}


@router.get("/{provider}/resources")
def get_resources(provider: str):
    if provider != AWSProvider.name:
        return {"error": f"Unknown provider: {provider}"}
    resource_list = []
    for resource_type, provider_types in AWSProvider.get_resource_types().items():
        for pt in provider_types:
            resource_list.append({"type": resource_type, "provider_type": pt})
    return {"provider": provider, "resources": resource_list}
