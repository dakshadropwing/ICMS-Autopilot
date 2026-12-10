"""
Base Data Models and Abstract Interfaces for the Central Orchestrator Subsystem.
"""

from abc import ABC, abstractmethod
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field


class AgentExecutionContext(BaseModel):
    session_id: str = Field(default="default_session")
    user_id: Optional[int] = None
    user_role: str = "anonymous"
    channel: str = "web"
    correlation_id: str = Field(default_factory=lambda: __import__("uuid").uuid4().hex)
    metadata: Dict[str, Any] = Field(default_factory=dict)
    active_tracking_id: Optional[str] = None
    hydrated_db_context: Dict[str, Any] = Field(default_factory=dict)
    rag_context_str: Optional[str] = None


class AgentExecutionResult(BaseModel):
    agent_name: str
    response_text: str
    session_id: str
    tool_results: List[Dict[str, Any]] = Field(default_factory=list)
    sources: List[Dict[str, Any]] = Field(default_factory=list)
    escalated: bool = False
    escalation_ticket: Optional[Dict[str, Any]] = None
    latency_ms: float = 0.0
    tokens_used: int = 0
    cost_inr: float = 0.0
    requires_approval: bool = False
    approval_request_id: Optional[str] = None


class BaseAgentInterface(ABC):
    """Abstract interface that all domain and conversational agents conform to."""

    @abstractmethod
    async def run(
        self,
        message: str,
        context: AgentExecutionContext,
        model_override: Optional[str] = None,
    ) -> AgentExecutionResult:
        """Executes a single conversational or automated turn."""
        pass
