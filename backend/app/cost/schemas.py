"""Cost estimation schemas."""
from typing import List, Optional
from pydantic import BaseModel


class ResourceCostEstimate(BaseModel):
    resource_id: str
    resource_name: str
    resource_type: str
    category: str            # compute / storage / database / network / other
    monthly_cost_usd: float
    description: str         # Human-readable pricing explanation


class CostEstimate(BaseModel):
    provider: str
    region: str
    currency: str = "USD"
    monthly_estimate: float
    disclaimer: str = (
        "These are approximate estimates based on public pricing data. "
        "Actual AWS costs depend on usage, reserved instances, savings plans, "
        "data transfer, and other factors. This is NOT an actual AWS bill."
    )
    resources: List[ResourceCostEstimate] = []
    categories: dict = {}    # category -> total cost
