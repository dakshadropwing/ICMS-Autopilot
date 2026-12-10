"""
Automation Scheduler and Delay Manager.
Manages deferred actions, cron trigger evaluations, and periodic job dispatching.
"""
import uuid
import datetime
import logging
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.schemas.ai import ActionDefinition

logger = logging.getLogger("icms.ai.automation.scheduler")


class ScheduledJob(BaseModel):
    job_id: str
    action: ActionDefinition
    context: Dict[str, Any]
    execute_at: datetime.datetime
    status: str = "pending"  # "pending", "executed", "cancelled"


class AutomationScheduler:
    """Manages in-memory / worker schedule queues."""

    def __init__(self):
        self._jobs: Dict[str, ScheduledJob] = {}

    def schedule_delayed_action(
        self,
        action: ActionDefinition,
        context: Dict[str, Any],
        delay_seconds: int,
    ) -> ScheduledJob:
        """Schedules an action to run after a specified delay in seconds."""
        job_id = f"job_{uuid.uuid4().hex[:12]}"
        now = datetime.datetime.now(datetime.timezone.utc)
        exec_time = now + datetime.timedelta(seconds=delay_seconds)

        job = ScheduledJob(
            job_id=job_id,
            action=action,
            context=context,
            execute_at=exec_time,
        )
        self._jobs[job_id] = job
        return job

    def get_pending_jobs(self) -> List[ScheduledJob]:
        """Returns jobs whose execute_at has passed and are still pending."""
        now = datetime.datetime.now(datetime.timezone.utc)
        ready = []
        for job in self._jobs.values():
            if job.status == "pending" and job.execute_at <= now:
                ready.append(job)
        return ready

    def mark_job_completed(self, job_id: str) -> None:
        if job_id in self._jobs:
            self._jobs[job_id].status = "executed"

    def cancel_job(self, job_id: str) -> None:
        if job_id in self._jobs:
            self._jobs[job_id].status = "cancelled"

    def run_payment_reminder_sweep(self, hours_unpaid: int, db: Session, tenant_id: Optional[int] = None) -> Dict[str, Any]:
        """Finds real shipments still `payment_status == "pending"` after
        `hours_unpaid`, and sends each a real WhatsApp reminder (same tool
        the automation engine's own SEND_WHATSAPP action uses) rather than
        just reporting a count. Returns which bookings were notified and
        which were skipped (no phone on file), never a fabricated "done"."""
        from app.models.shipment import Shipment
        from app.ai.tools.communication_tools import send_whatsapp_message

        cutoff = datetime.datetime.utcnow() - datetime.timedelta(hours=hours_unpaid)
        q = (
            db.query(Shipment)
            .filter(Shipment.payment_status == "pending")
            .filter(Shipment.created_at <= cutoff)
            .filter(Shipment.status.notin_(["cancelled", "delivered"]))
        )
        if tenant_id is not None:
            q = q.filter(Shipment.tenant_id == tenant_id)
        shipments = q.all()

        notified, skipped = [], []
        for shipment in shipments:
            phone = shipment.sender_phone
            if not phone:
                skipped.append(shipment.booking_number)
                continue
            result = send_whatsapp_message(
                recipient_phone=phone,
                message=(
                    f"UniEx: Payment for your shipment {shipment.booking_number} is still "
                    f"pending. Please complete payment to avoid dispatch delay."
                ),
                is_promotional=False,
                db=db,
            )
            (notified if result.success else skipped).append(shipment.booking_number)

        return {
            "hours_unpaid": hours_unpaid,
            "checked": len(shipments),
            "notified": notified,
            "skipped": skipped,
        }

    def run_document_compliance_sweep(self, db: Session, tenant_id: Optional[int] = None) -> Dict[str, Any]:
        """Finds real, not-yet-dispatched international shipments (receiver
        outside India) whose customer has no approved KYC document on file,
        and flags each with a real exception row (same model the manual
        exception-review workflow and app/ai/tools/exception_tools.py both
        already use) rather than just reporting a count."""
        from app.models.shipment import Shipment
        from app.models.kyc import KYCDocument
        from app.models.cash import Exception_

        q = (
            db.query(Shipment)
            .filter(Shipment.receiver_country.isnot(None))
            .filter(Shipment.receiver_country != "India")
            .filter(Shipment.status.notin_(["cancelled", "delivered"]))
        )
        if tenant_id is not None:
            q = q.filter(Shipment.tenant_id == tenant_id)
        shipments = q.all()

        flagged, compliant = [], []
        for shipment in shipments:
            has_approved_kyc = (
                db.query(KYCDocument)
                .filter(KYCDocument.user_id == shipment.customer_id)
                .filter(KYCDocument.status == "approved")
                .filter(KYCDocument.is_superseded.is_(False))
                .first()
                is not None
            )
            if has_approved_kyc:
                compliant.append(shipment.booking_number)
                continue

            already_flagged = (
                db.query(Exception_)
                .filter(Exception_.shipment_id == shipment.id)
                .filter(Exception_.exception_type == "kyc_compliance_missing")
                .filter(Exception_.status == "open")
                .first()
            )
            if already_flagged is None:
                db.add(Exception_(
                    exception_type="kyc_compliance_missing",
                    severity="high",
                    shipment_id=shipment.id,
                    title=f"Missing KYC for international shipment {shipment.booking_number}",
                    detail=(
                        f"Shipment to {shipment.receiver_country} has no approved KYC "
                        f"document on file for the sending customer."
                    ),
                ))
                db.commit()
            flagged.append(shipment.booking_number)

        return {
            "checked": len(shipments),
            "flagged": flagged,
            "compliant": compliant,
        }


automation_scheduler = AutomationScheduler()
