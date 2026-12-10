"""
Pre-configured Standard Business Automation Workflows (#1 to #16).
Implements complete rule definitions, condition trees, action templates, and escalation policies.
"""
from typing import List
from app.schemas.ai import (
    ConditionRule,
    ConditionOperator,
    ActionDefinition,
    ActionType,
    AutomationEventType,
)
from app.core.config import settings
from app.ai.automation.engine import AutomationRule, AutomationEngine


def get_standard_workflows() -> List[AutomationRule]:
    """Returns all 16 standard business automation rules."""
    portal_url = (settings.FRONTEND_URL or "http://localhost:3000").rstrip("/")
    rules = [
        # Workflow #1: Lead Follow-up
        AutomationRule(
            rule_id="WF-01-LEAD-FOLLOWUP",
            name="Lead Automated Follow-up",
            trigger_event_type=AutomationEventType.LEAD_CREATED.value,
            condition=ConditionRule(
                operator=ConditionOperator.AND,
                rules=[
                    ConditionRule(field="status", operator=ConditionOperator.EQUALS, value="new"),
                    ConditionRule(field="unattended_minutes", operator=ConditionOperator.GREATER_THAN_OR_EQUAL, value=30),
                ],
            ),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": f"Hi {{customer_name}}! Thank you for your inquiry with UniEx. View our instant courier rates here: {portal_url}/pricing?lead={{lead_id}}",
                    },
                ),
                ActionDefinition(
                    action_type=ActionType.SEND_EMAIL,
                    parameters={
                        "subject": "Your UniEx International Shipping Quote",
                        "body": "<p>Hi {customer_name},</p><p>We received your inquiry. Get your customized quote here: https://uniex.in/quote/{lead_id}</p>",
                    },
                ),
            ],
        ),

        # Workflow #2: Quote Follow-up
        AutomationRule(
            rule_id="WF-02-QUOTE-FOLLOWUP",
            name="Quote Follow-up & 24h Incentive",
            trigger_event_type=AutomationEventType.QUOTE_CALCULATED.value,
            condition=ConditionRule(
                operator=ConditionOperator.AND,
                rules=[
                    ConditionRule(field="has_booking", operator=ConditionOperator.EQUALS, value=False),
                    ConditionRule(field="quote_age_hours", operator=ConditionOperator.GREATER_THAN_OR_EQUAL, value=2),
                ],
            ),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": "Hello {customer_name}! Ready to send your package to {destination_country}? Complete your booking today with code SAVE5 for 5% off: https://uniex.in/book?quote={quote_id}",
                        "is_promotional": True,
                    },
                ),
            ],
        ),

        # Workflow #3: Booking Confirmation
        AutomationRule(
            rule_id="WF-03-BOOKING-CONFIRMATION",
            name="Booking Confirmation & Invoice Dispatch",
            trigger_event_type=AutomationEventType.SHIPMENT_CREATED.value,
            condition=ConditionRule(field="status", operator=ConditionOperator.EQUALS, value="booked"),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": f"🎉 Booking Confirmed! Your UniEx shipment {{booking_number}} to {{receiver_country}} is booked. Pickup scheduled for {{pickup_date}} ({{pickup_slot}}). Track: {portal_url}/dashboard",
                    },
                ),
                ActionDefinition(
                    action_type=ActionType.SEND_EMAIL,
                    parameters={
                        "subject": "Booking Confirmed — {booking_number} | UniEx",
                        "body": "<p>Your booking <strong>{booking_number}</strong> is confirmed. Pickup: {pickup_date} ({pickup_slot}).</p>",
                    },
                ),
            ],
        ),

        # Workflow #4: Payment Reminder
        AutomationRule(
            rule_id="WF-04-PAYMENT-REMINDER",
            name="Pre-Pickup Payment Reminder",
            trigger_event_type=AutomationEventType.PAYMENT_PENDING.value,
            condition=ConditionRule(field="payment_status", operator=ConditionOperator.EQUALS, value="pending"),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": f"Reminder: Complete payment of ₹{{amount}} for booking {{booking_number}} before pickup: {portal_url}/dashboard",
                    },
                ),
            ],
        ),

        # Workflow #5: Pickup Notification
        AutomationRule(
            rule_id="WF-05-PICKUP-ASSIGNED",
            name="Pickup Executive Assigned Alert",
            trigger_event_type=AutomationEventType.PICKUP_ASSIGNED.value,
            condition=ConditionRule(field="executive_name", operator=ConditionOperator.NOT_EQUALS, value=None),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": "🚚 Pickup Assigned: Executive {executive_name} ({executive_phone}) has been assigned for shipment {booking_number}. Scheduled slot: {pickup_slot}.",
                    },
                ),
            ],
        ),

        # Workflow #6: Pickup Failure / Reschedule
        AutomationRule(
            rule_id="WF-06-PICKUP-FAILED-RESCHEDULE",
            name="Pickup Failure Auto-Reschedule Prompt",
            trigger_event_type=AutomationEventType.PICKUP_FAILED.value,
            condition=ConditionRule(field="attempt_count", operator=ConditionOperator.LESS_THAN, value=3),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": "We missed you! Pickup for {booking_number} could not be completed ({failure_reason}). Choose a new slot: 1️⃣ Tomorrow Morning (10am-1pm) 2️⃣ Tomorrow Afternoon (1pm-4pm). Reply 1 or 2.",
                    },
                ),
                ActionDefinition(
                    action_type=ActionType.AUTO_RESCHEDULE_PICKUP,
                    parameters={
                        "shipment_id": "{shipment_id}",
                        "remarks": "Auto-rescheduled after initial failed attempt",
                    },
                ),
            ],
        ),

        # Workflow #7: Shipment Status Milestone Notification
        AutomationRule(
            rule_id="WF-07-STATUS-UPDATE",
            name="Milestone Tracking Update Notification",
            trigger_event_type=AutomationEventType.TRACKING_EVENT_ADDED.value,
            condition=ConditionRule(field="status", operator=ConditionOperator.IN_LIST, value=["in_transit", "customs_cleared", "out_for_delivery"]),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": f"📦 Tracking Update: Shipment {{booking_number}} is now {{status}} at {{location}}. Live tracking: {portal_url}/dashboard",
                    },
                ),
            ],
        ),

        # Workflow #8: Non-Delivery Report (NDR) Recovery
        AutomationRule(
            rule_id="WF-08-NDR-RECOVERY",
            name="NDR Automated Voice & WhatsApp Outreach",
            trigger_event_type=AutomationEventType.DELIVERY_FAILED.value,
            condition=ConditionRule(field="ndr_reason", operator=ConditionOperator.NOT_EQUALS, value=None),
            actions=[
                ActionDefinition(
                    action_type=ActionType.TRIGGER_VOICE_CALL,
                    parameters={
                        "intent": "ndr_recovery",
                        "phone": "{customer_phone}",
                    },
                ),
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": "⚠️ Delivery Attempt Failed for {booking_number}: {ndr_reason}. Please confirm your address or provide alternate delivery instructions: https://uniex.in/ndr/{booking_number}",
                    },
                ),
            ],
        ),

        # Workflow #9: Delivery Confirmation & POD
        AutomationRule(
            rule_id="WF-09-DELIVERY-POD",
            name="Delivery Confirmation & POD Link",
            trigger_event_type=AutomationEventType.SHIPMENT_DELIVERED.value,
            condition=ConditionRule(field="status", operator=ConditionOperator.EQUALS, value="delivered"),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": "✅ Delivered! Your shipment {booking_number} was successfully delivered to {receiver_name}. View Proof of Delivery (POD): https://uniex.in/pod/{booking_number}",
                    },
                ),
            ],
        ),

        # Workflow #10: CSAT / Feedback Prompt
        AutomationRule(
            rule_id="WF-10-CSAT-FEEDBACK",
            name="Customer CSAT & NPS Survey",
            trigger_event_type=AutomationEventType.SHIPMENT_DELIVERED.value,
            condition=ConditionRule(field="status", operator=ConditionOperator.EQUALS, value="delivered"),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": "How was your experience shipping {booking_number} with UniEx? Rate us 1 (Poor) to 5 (Excellent) by replying with a number.",
                    },
                    delay_seconds=3600,  # 1 hour after delivery
                ),
            ],
        ),

        # Workflow #11: Customer Retention Reactivation
        AutomationRule(
            rule_id="WF-11-RETENTION-REACTIVATION",
            name="Dormant Customer Reactivation Outreach",
            trigger_event_type=AutomationEventType.CRON_DAILY_RETENTION.value,
            condition=ConditionRule(field="inactive_days", operator=ConditionOperator.GREATER_THAN_OR_EQUAL, value=30),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": "We miss you at UniEx, {customer_name}! Book your next international shipment this week with code WELCOMEBACK for ₹500 off.",
                        "is_promotional": True,
                    },
                ),
            ],
        ),

        # Workflow #12: Vendor SLA Breach Alert
        AutomationRule(
            rule_id="WF-12-VENDOR-SLA-BREACH",
            name="Vendor Transit SLA Breach Ops Alert",
            trigger_event_type=AutomationEventType.TRACKING_SLA_BREACHED.value,
            condition=ConditionRule(field="delay_hours", operator=ConditionOperator.GREATER_THAN_OR_EQUAL, value=24),
            actions=[
                ActionDefinition(
                    action_type=ActionType.CREATE_OPS_TASK,
                    parameters={
                        "title": "SLA Breach: {courier_name} on {booking_number}",
                        "description": "Carrier exceeded estimated delivery by {delay_hours} hours on route to {receiver_country}.",
                        "priority": "high",
                    },
                ),
            ],
        ),

        # Workflow #13: Outstanding Payment Dunning
        AutomationRule(
            rule_id="WF-13-ACCOUNTS-DUNNING",
            name="Overdue Ledger Dunning Escalation",
            trigger_event_type=AutomationEventType.CRON_DAILY_ACCOUNTS.value,
            condition=ConditionRule(field="days_overdue", operator=ConditionOperator.GREATER_THAN, value=7),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_EMAIL,
                    parameters={
                        "subject": "URGENT: Outstanding Balance Notice — UniEx",
                        "body": "<p>Dear Customer,</p><p>Your invoice for {booking_number} is {days_overdue} days overdue (Amount: ₹{amount}). Please settle immediately: https://pay.uniex.in</p>",
                    },
                ),
                ActionDefinition(
                    action_type=ActionType.FLAG_DISCREPANCY,
                    parameters={"reason": "Overdue payment > 7 days", "booking_number": "{booking_number}"},
                ),
            ],
        ),

        # Workflow #14: Management Anomaly Alert
        AutomationRule(
            rule_id="WF-14-QA-ANOMALY-ALERT",
            name="Operational Anomaly Severity Escalation",
            trigger_event_type=AutomationEventType.QA_ANOMALY_DETECTED.value,
            condition=ConditionRule(field="severity", operator=ConditionOperator.IN_LIST, value=["high", "critical"]),
            actions=[
                ActionDefinition(
                    action_type=ActionType.ESCALATE_INCIDENT,
                    parameters={
                        "severity": "{severity}",
                        "reason": "{anomaly_description}",
                    },
                ),
            ],
        ),

        # Workflow #15: Daily CEO AI Briefing
        AutomationRule(
            rule_id="WF-15-CEO-BRIEF",
            name="Daily Executive Management Intelligence Brief",
            trigger_event_type=AutomationEventType.CRON_DAILY_CEO_BRIEF.value,
            condition=ConditionRule(field="schedule_date", operator=ConditionOperator.NOT_EQUALS, value=None),
            actions=[
                ActionDefinition(
                    action_type=ActionType.CREATE_OPS_TASK,
                    parameters={
                        "title": "Daily CEO Brief generated for {schedule_date}",
                        "description": "24h KPI summary, revenue metrics, and operational exception report dispatched.",
                        "priority": "low",
                    },
                ),
            ],
        ),

        # Workflow #16: Address Discrepancy Verification
        AutomationRule(
            rule_id="WF-16-ADDRESS-VERIFICATION",
            name="Address & Pincode Verification Outreach",
            trigger_event_type=AutomationEventType.SHIPMENT_CREATED.value,
            condition=ConditionRule(field="address_verified", operator=ConditionOperator.EQUALS, value=False),
            actions=[
                ActionDefinition(
                    action_type=ActionType.SEND_WHATSAPP,
                    parameters={
                        "message": "Hi {sender_name}, please verify your pickup address ({sender_address}, PIN: {sender_pincode}) to avoid pickup delays: https://uniex.in/verify-address/{booking_number}",
                    },
                ),
            ],
        ),
    ]
    return rules


def register_all_standard_workflows(engine: AutomationEngine) -> None:
    """Registers all 16 standard business automation workflows into the given engine."""
    for rule in get_standard_workflows():
        engine.register_rule(rule)
