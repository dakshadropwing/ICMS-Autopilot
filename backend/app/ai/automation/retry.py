"""
Retry and Exponential Backoff Manager for Automation Actions.
Implements full jitter exponential backoff to handle transient network and provider errors.
"""
import random
import asyncio
import logging
from typing import Callable, Any, Tuple, Type, Optional
from pydantic import BaseModel

logger = logging.getLogger("icms.ai.automation.retry")


class RetryPolicy(BaseModel):
    max_attempts: int = 3
    base_delay_seconds: float = 1.0
    backoff_factor: float = 2.0
    max_delay_seconds: float = 60.0
    jitter: bool = True


def compute_backoff_delay(
    attempt: int,
    base_delay: float = 1.0,
    backoff_factor: float = 2.0,
    max_delay: float = 60.0,
    jitter: bool = True,
) -> float:
    """
    Computes delay for retry attempt `attempt` (1-indexed).
    Formula: min(max_delay, base_delay * (backoff_factor ^ (attempt - 1)) + uniform(0, base_delay))
    """
    raw_delay = base_delay * (backoff_factor ** max(0, attempt - 1))
    if jitter:
        jitter_val = random.uniform(0.0, base_delay)
        raw_delay += jitter_val

    return min(max_delay, raw_delay)


async def execute_with_retry(
    func: Callable[..., Any],
    *args: Any,
    policy: Optional[RetryPolicy] = None,
    retryable_exceptions: Tuple[Type[Exception], ...] = (Exception,),
    **kwargs: Any,
) -> Any:
    """
    Executes an async callable with configurable exponential backoff and jitter.
    """
    pol = policy or RetryPolicy()
    last_exception: Optional[Exception] = None

    for attempt in range(1, pol.max_attempts + 1):
        try:
            if asyncio.iscoroutinefunction(func):
                return await func(*args, **kwargs)
            else:
                return func(*args, **kwargs)
        except retryable_exceptions as e:
            last_exception = e
            if attempt >= pol.max_attempts:
                logger.error(f"Execution failed after {pol.max_attempts} attempts: {str(e)}")
                raise e

            delay = compute_backoff_delay(
                attempt=attempt,
                base_delay=pol.base_delay_seconds,
                backoff_factor=pol.backoff_factor,
                max_delay=pol.max_delay_seconds,
                jitter=pol.jitter,
            )
            logger.warning(f"Attempt {attempt} failed ({str(e)}). Retrying in {delay:.2f}s...")
            await asyncio.sleep(delay)

    if last_exception:
        raise last_exception
