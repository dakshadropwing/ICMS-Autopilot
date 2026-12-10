"""
UniEx ICMS - Tool Registry Unit Tests
Tests @registry.register registration, OpenAI-style schema generation, async
execution, and the global registry's contents.
"""
import asyncio

from pydantic import BaseModel

from app.ai.tools.registry import ToolRegistry, tool_registry
import app.ai.tools  # noqa: F401 - registers all tools

_SUM_SCHEMA = {
    "type": "object",
    "properties": {"a": {"type": "integer"}, "b": {"type": "integer"}},
    "required": ["a"],
}


def _registry_with_sum():
    registry = ToolRegistry()

    @registry.register(name="test_calc", description="Calculate sum of two numbers",
                       parameters=_SUM_SCHEMA, category="math")
    def sample_calc(a: int, b: int = 10) -> int:
        return a + b

    return registry


def test_tool_registry_registration():
    registry = _registry_with_sum()
    tool = registry.get_tool("test_calc")
    assert tool is not None
    assert tool.name == "test_calc"
    assert tool.description == "Calculate sum of two numbers"
    assert tool.category == "math"
    assert "a" in tool.parameters["properties"]
    assert "b" not in tool.parameters["required"]
    assert registry.get_tool("missing") is None


def test_list_tools_filters_by_category():
    registry = _registry_with_sum()

    @registry.register(name="other", description="x", parameters={"type": "object", "properties": {}}, category="misc")
    def other():
        return 1

    assert {t.name for t in registry.list_tools()} == {"test_calc", "other"}
    assert [t.name for t in registry.list_tools(category="math")] == ["test_calc"]


def test_schema_generation_openai():
    registry = _registry_with_sum()
    schemas = registry.get_schemas()
    assert len(schemas) == 1
    s = schemas[0]
    assert s["type"] == "function"
    assert s["function"]["name"] == "test_calc"
    assert s["function"]["parameters"]["required"] == ["a"]

    # Selecting by name ignores unknown names.
    assert registry.get_schemas(tool_names=["test_calc", "nope"]) == schemas
    assert registry.get_schemas(tool_names=["nope"]) == [] or len(registry.get_schemas(tool_names=["nope"])) == 0


def test_tool_execution_sync_and_async_functions():
    registry = _registry_with_sum()

    @registry.register(name="async_calc", description="async sum", parameters=_SUM_SCHEMA)
    async def async_calc(a: int, b: int = 10) -> int:
        return a + b

    sync_res = asyncio.run(registry.execute_tool("test_calc", {"a": 5, "b": 7}))
    assert sync_res == {"success": True, "tool_name": "test_calc", "result": 12}

    async_res = asyncio.run(registry.execute_tool("async_calc", {"a": 1}))
    assert async_res["success"] is True
    assert async_res["result"] == 11


def test_tool_execution_serializes_pydantic_results():
    registry = ToolRegistry()

    class Out(BaseModel):
        value: int

    @registry.register(name="model_tool", description="returns a model", parameters={"type": "object", "properties": {}})
    def model_tool():
        return Out(value=3)

    res = asyncio.run(registry.execute_tool("model_tool", {}))
    assert res["result"] == {"value": 3}


def test_tool_execution_error_handling():
    registry = ToolRegistry()

    @registry.register(name="boom", description="always fails", parameters={"type": "object", "properties": {}})
    def boom():
        raise ValueError("kaboom")

    res = asyncio.run(registry.execute_tool("boom", {}))
    assert res["success"] is False
    assert "kaboom" in res["error"]

    missing = asyncio.run(registry.execute_tool("not_registered", {}))
    assert missing["success"] is False
    assert "not registered" in missing["error"]

    # A wrong argument name is reported, not raised.
    bad_args = asyncio.run(_registry_with_sum().execute_tool("test_calc", {"wrong": 1}))
    assert bad_args["success"] is False


def test_global_registry_contains_icms_tools():
    names = {t.name for t in tool_registry.list_tools()}
    assert len(names) >= 40
    for expected in ("calculate_volumetric_weight", "get_shipment_tracking"):
        assert expected in names
