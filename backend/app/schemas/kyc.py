"""Pydantic schemas for Administration & Tools Prompt 3: KYC Verification & AI KYC Agent."""
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class KycSubmissionAssignRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reviewer_id: int = Field(..., gt=0)
    notes: Optional[str] = Field(default=None, max_length=500)


class KycDocumentVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_valid: bool
    reviewer_notes: Optional[str] = Field(default=None, max_length=1000)


class KycSubmissionLifecycleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal[
        "under_review",
        "additional_info_required",
        "approved",
        "rejected",
        "expired",
    ]
    reason: Optional[str] = Field(default=None, max_length=1000)
    reviewer_notes: Optional[str] = Field(default=None, max_length=1000)


class KycAgentQueryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=2000)
    submission_id: Optional[int] = None
