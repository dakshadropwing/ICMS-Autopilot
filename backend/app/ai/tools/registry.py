"""
Central Tool Registry and Dispatcher for UniEx AI Agents.
Provides JSON schema generation for LLM function calling and async tool execution.
"""

import inspect
import json
import logging
from typing import Dict, Any, Callable, List, Optional
from pydantic import BaseModel

logger = logging.getLogger("icms.ai.tools.registry")


class ToolDefinition:
    def __init__(
        self,
        name: str,
        description: str,
        parameters: Dict[str, Any],
        func: Callable,
        category: str = "general",
    ):
        self.name = name
        self.description = description
        self.parameters = parameters
        self.func = func
        self.category = category

    def to_openai_schema(self) -> Dict[str, Any]:
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.parameters,
            }
        }


class ToolRegistry:
    def __init__(self):
        self._tools: Dict[str, ToolDefinition] = {}

    def register(
        self,
        name: str,
        description: str,
        parameters: Dict[str, Any],
        category: str = "general",
    ):
        """Decorator to register a tool function."""
        def decorator(func: Callable):
            self._tools[name] = ToolDefinition(
                name=name,
                description=description,
                parameters=parameters,
                func=func,
                category=category,
            )
            return func
        return decorator

    def get_tool(self, name: str) -> Optional[ToolDefinition]:
        return self._tools.get(name)

    def list_tools(self, category: Optional[str] = None) -> List[ToolDefinition]:
        if category:
            return [t for t in self._tools.values() if t.category == category]
        return list(self._tools.values())

    def get_schemas(self, tool_names: Optional[List[str]] = None) -> List[Dict[str, Any]]:
        """Get OpenAI-compatible JSON schemas for registered tools."""
        if tool_names:
            return [self._tools[name].to_openai_schema() for name in tool_names if name in self._tools]
        return [t.to_openai_schema() for t in self._tools.values()]

    async def execute_tool(self, name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """Execute a registered tool by name with provided arguments."""
        tool = self.get_tool(name)
        if not tool:
            return {
                "success": False,
                "error": f"Tool '{name}' is not registered.",
            }

        try:
            if inspect.iscoroutinefunction(tool.func):
                result = await tool.func(**arguments)
            else:
                result = tool.func(**arguments)

            if isinstance(result, BaseModel):
                result = result.model_dump()

            return {
                "success": True,
                "tool_name": name,
                "result": result,
            }
        except Exception as e:
            logger.error(f"Error executing tool '{name}': {e}", exc_info=True)
            return {
                "success": False,
                "tool_name": name,
                "error": str(e),
            }


tool_registry = ToolRegistry()
