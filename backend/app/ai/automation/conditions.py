"""
Condition Evaluator and Boolean Predicate Engine for Automation Rules.
Evaluates nested AND/OR/NOT condition trees against ERP state payloads.
"""
import re
from typing import Dict, Any, Optional, List
from app.schemas.ai import ConditionRule, ConditionOperator


def _extract_field_value(data: Dict[str, Any], field_path: str) -> Any:
    """
    Extracts a value from nested dictionaries using dot notation (e.g. 'customer.email').
    """
    parts = field_path.split(".")
    curr = data
    for p in parts:
        if isinstance(curr, dict) and p in curr:
            curr = curr[p]
        elif hasattr(curr, p):
            curr = getattr(curr, p)
        else:
            return None
    return curr


resolve_field_path = _extract_field_value


def evaluate_single_condition(rule: ConditionRule, context: Dict[str, Any]) -> bool:
    """Evaluates a leaf condition rule against the context."""
    if not rule.field:
        return True

    actual_value = _extract_field_value(context, rule.field)
    expected_value = rule.value
    op = rule.operator

    if op == ConditionOperator.EQUALS:
        return actual_value == expected_value
    elif op == ConditionOperator.NOT_EQUALS:
        return actual_value != expected_value
    elif op == ConditionOperator.GREATER_THAN:
        if actual_value is None or expected_value is None:
            return False
        return float(actual_value) > float(expected_value)
    elif op == ConditionOperator.GREATER_THAN_OR_EQUAL:
        if actual_value is None or expected_value is None:
            return False
        return float(actual_value) >= float(expected_value)
    elif op == ConditionOperator.LESS_THAN:
        if actual_value is None or expected_value is None:
            return False
        return float(actual_value) < float(expected_value)
    elif op == ConditionOperator.LESS_THAN_OR_EQUAL:
        if actual_value is None or expected_value is None:
            return False
        return float(actual_value) <= float(expected_value)
    elif op == ConditionOperator.CONTAINS:
        if actual_value is None:
            return False
        return str(expected_value).lower() in str(actual_value).lower()
    elif op == ConditionOperator.IN_LIST:
        if actual_value is None or not isinstance(expected_value, (list, set, tuple)):
            return False
        return actual_value in expected_value
    elif op == ConditionOperator.REGEX:
        if actual_value is None or not expected_value:
            return False
        return bool(re.search(str(expected_value), str(actual_value)))

    return False


def evaluate_condition_tree(rule: Optional[ConditionRule], context: Dict[str, Any]) -> bool:
    """
    Recursively evaluates a nested condition rule tree against the context.
    """
    if not rule:
        return True

    op = rule.operator

    # Logical Combinators
    if op == ConditionOperator.AND:
        if not rule.rules:
            return True
        return all(evaluate_condition_tree(r, context) for r in rule.rules)

    elif op == ConditionOperator.OR:
        if not rule.rules:
            return False
        return any(evaluate_condition_tree(r, context) for r in rule.rules)

    elif op == ConditionOperator.NOT:
        if not rule.rules or len(rule.rules) == 0:
            return True
        return not evaluate_condition_tree(rule.rules[0], context)

    # Leaf Condition
    return evaluate_single_condition(rule, context)
