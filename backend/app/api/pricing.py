from fastapi import APIRouter
from app.schemas.pricing import PricingRequest, PricingResponse
from app.services.pricing_service import calculate_pricing

router = APIRouter(prefix="/pricing", tags=["pricing"])


@router.post("/calculate", response_model=PricingResponse)
def calculate_rate(req: PricingRequest):
    return calculate_pricing(req)

