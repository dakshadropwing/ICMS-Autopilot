"""Shared string enums.

These values were previously bare strings documented only in code comments, so
nothing stopped a client sending `payment_mode="free"` or an admin setting a
ticket status to anything at all. Declaring them here makes FastAPI reject
unknown values with a 422 instead of writing them to the database.

`_missing_` accepts case and separator variations so existing clients that send
"IN_PROGRESS" or "in progress" keep working.
"""
import enum


class _Lenient(str, enum.Enum):
    @classmethod
    def _missing_(cls, value):
        if not isinstance(value, str):
            return None
        needle = value.strip().lower().replace(" ", "_").replace("-", "_")
        for member in cls:
            if member.value == needle:
                return member
        return None


class PaymentMode(_Lenient):
    PREPAID_ONLINE = "prepaid_online"
    CASH_ON_PICKUP = "cash_on_pickup"
    APPROVED_CREDIT = "approved_credit"   # spec: "Special: Approved credit"


class PaymentStatus(_Lenient):
    PENDING = "pending"
    PAID = "paid"
    CASH_COLLECTED = "cash_collected"
    FAILED = "failed"
    REFUNDED = "refunded"


class UserRole(_Lenient):
    SUPERADMIN = "superadmin"
    ADMIN = "admin"
    PICKUP_EXECUTIVE = "pickup_executive"
    CUSTOMER = "customer"



class TicketStatus(_Lenient):
    """The eight statuses named in project-details.pdf section 6 + Prompt 5 new/waiting_internal."""
    NEW = "new"
    OPEN = "open"
    ASSIGNED = "assigned"
    IN_PROGRESS = "in_progress"
    WAITING_CUSTOMER = "waiting_customer"
    WAITING_INTERNAL = "waiting_internal"
    WAITING_VENDOR = "waiting_vendor"
    ESCALATED = "escalated"
    RESOLVED = "resolved"
    CLOSED = "closed"


class TicketPriority(_Lenient):
    LOW = "low"
    NORMAL = "normal"
    HIGH = "high"
    CRITICAL = "critical"


class TicketCategory(_Lenient):
    TRACKING = "tracking"
    PAYMENT = "payment"
    PRICING = "pricing"
    BILLING = "billing"
    RATES = "rates"
    PICKUP = "pickup"
    DELIVERY = "delivery"
    NDR = "ndr"
    CUSTOMS = "customs"
    REFUND = "refund"
    COMPLAINT = "complaint"
    GENERAL = "general"
    TECHNICAL = "technical"
    INQUIRY = "inquiry"
    ACCOUNT = "account"
    SHIPMENT = "shipment"
    INVOICE = "invoice"
    KYC = "kyc"


class DocumentStatus(_Lenient):
    MISSING = "missing"
    UPLOADED = "uploaded"
    UNDER_REVIEW = "under_review"
    VERIFIED = "verified"
    REJECTED = "rejected"
    EXPIRED = "expired"


# Default SLA per priority, in hours. Not client-confirmed - the deliverables
# checklist lists SLA targets as an outstanding input from the GM.
SLA_HOURS = {
    TicketPriority.CRITICAL: 4,
    TicketPriority.HIGH: 12,
    TicketPriority.NORMAL: 24,
    TicketPriority.LOW: 72,
}
