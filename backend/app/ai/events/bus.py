"""
Pub/Sub Event Bus for UniEx AI Infrastructure.
Supports synchronous and asynchronous event publishing, listener registration,
and event broadcasting across domain modules.
"""

import asyncio
import logging
from typing import Dict, List, Callable, Any, Optional
from app.schemas.ai import AutomationEvent

logger = logging.getLogger("icms.ai.events.bus")


class EventBus:
    """
    Decoupled Pub/Sub event broker managing listeners for AutomationEvents.
    """

    def __init__(self):
        self._async_subscribers: Dict[str, List[Callable[[AutomationEvent], Any]]] = {}
        self._sync_subscribers: Dict[str, List[Callable[[AutomationEvent], Any]]] = {}
        self._wildcard_subscribers: List[Callable[[AutomationEvent], Any]] = []

    def subscribe_async(self, event_type: str, callback: Callable[[AutomationEvent], Any]) -> None:
        """Registers an async callback for a specific event type."""
        if event_type not in self._async_subscribers:
            self._async_subscribers[event_type] = []
        self._async_subscribers[event_type].append(callback)
        logger.debug(f"Subscribed async listener to event '{event_type}'")

    def subscribe_sync(self, event_type: str, callback: Callable[[AutomationEvent], Any]) -> None:
        """Registers a sync callback for a specific event type."""
        if event_type not in self._sync_subscribers:
            self._sync_subscribers[event_type] = []
        self._sync_subscribers[event_type].append(callback)
        logger.debug(f"Subscribed sync listener to event '{event_type}'")

    def subscribe_all(self, callback: Callable[[AutomationEvent], Any]) -> None:
        """Registers a wildcard listener receiving all published events."""
        self._wildcard_subscribers.append(callback)

    async def publish_async(self, event: AutomationEvent) -> int:
        """
        Asynchronously publishes an event to all matching subscribers.
        Returns the number of invoked listeners.
        """
        listeners = list(self._async_subscribers.get(event.event_type, []))
        listeners.extend(self._wildcard_subscribers)

        invoked_count = 0
        tasks = []
        for listener in listeners:
            try:
                if asyncio.iscoroutinefunction(listener):
                    tasks.append(listener(event))
                else:
                    listener(event)
                invoked_count += 1
            except Exception as e:
                logger.error(f"Error preparing listener for event {event.event_id}: {e}", exc_info=True)

        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

        logger.info(f"Published event [{event.event_id} ({event.event_type})] to {invoked_count} listeners")
        return invoked_count

    def publish_sync(self, event: AutomationEvent) -> int:
        """Synchronous event publisher for non-async execution paths."""
        listeners = list(self._sync_subscribers.get(event.event_type, []))
        listeners.extend(self._wildcard_subscribers)

        invoked_count = 0
        for listener in listeners:
            try:
                listener(event)
                invoked_count += 1
            except Exception as e:
                logger.error(f"Error in sync listener for event {event.event_id}: {e}", exc_info=True)

        return invoked_count

    def clear_subscribers(self) -> None:
        """Clears all subscribers (used in testing)."""
        self._async_subscribers.clear()
        self._sync_subscribers.clear()
        self._wildcard_subscribers.clear()


event_bus = EventBus()
