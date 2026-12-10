import datetime
from sqlalchemy import Column, Integer, String, Float, ForeignKey, Date, DateTime, Boolean, Text, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class Shipment(Base):
    __tablename__ = "shipments"
    __table_args__ = (
        Index("ix_shipments_tenant_status_created", "tenant_id", "status", "created_at"),
        Index("ix_shipments_customer_created", "customer_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    booking_number = Column(String, unique=True, index=True, nullable=False)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    # Origin & Receiver Route Endpoints
    origin_country = Column(String, nullable=True)
    origin_country_code = Column(String(4), nullable=True)

    # Sender info
    sender_name = Column(String, nullable=False)
    sender_phone = Column(String, nullable=True)
    sender_email = Column(String, nullable=True)
    sender_address = Column(String, nullable=True)
    sender_pincode = Column(String, nullable=True)
    sender_city = Column(String, nullable=True)
    sender_state = Column(String, nullable=True)
    sender_lat = Column(Float, nullable=True)
    sender_lng = Column(Float, nullable=True)
    sender_address_pending = Column(Boolean, default=False, nullable=True, index=True)
    sender_address_locked = Column(Boolean, default=False, nullable=True, index=True)

    # Receiver info
    receiver_name = Column(String, nullable=False)
    receiver_phone = Column(String, nullable=True)
    receiver_email = Column(String, nullable=True)
    receiver_address = Column(String, nullable=True)
    receiver_city = Column(String, nullable=True)
    receiver_state = Column(String, nullable=True)
    receiver_pincode = Column(String, nullable=True)
    receiver_country = Column(String, nullable=False)
    destination_country_code = Column(String(4), nullable=True)
    receiver_lat = Column(Float, nullable=True)
    receiver_lng = Column(Float, nullable=True)
    receiver_address_pending = Column(Boolean, default=False, nullable=True, index=True)
    receiver_address_locked = Column(Boolean, default=False, nullable=True, index=True)

    # Package details
    actual_weight = Column(Float, nullable=False)
    length = Column(Float, nullable=True)
    width = Column(Float, nullable=True)
    height = Column(Float, nullable=True)
    volumetric_weight = Column(Float, nullable=True)
    chargeable_weight = Column(Float, nullable=True)
    # True when the customer didn't know the exact weight/dimensions at
    # booking and was charged an advance estimate instead (see
    # shipment_service.MINIMUM_ESTIMATE_WEIGHT_KG). advance_amount freezes
    # what was actually captured at booking time; balance_due is computed
    # once ops re-weighs the package and reprices (update_shipment_measurements).
    weight_pending = Column(Boolean, default=False, nullable=True, index=True)
    advance_amount = Column(Float, nullable=True)
    balance_due = Column(Float, default=0.0, nullable=True)
    # Hub this shipment is attributed to. Nullable — no booking/pickup-assignment
    # flow writes this yet, so it stays empty until that write path is built.
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=True, index=True)
    category = Column(String, nullable=True)
    description = Column(String, nullable=True)       # parcel contents description
    item_description = Column(Text, nullable=True)    # detailed item manifest
    declared_value = Column(Float, nullable=True)     # customs declared value (INR)
    customer_product_value = Column(Float, nullable=True)  # declared product / goods valuation (INR)
    special_instructions = Column(Text, nullable=True)
    insurance = Column(Boolean, default=False)
    insurance_value = Column(Float, nullable=True)
    boxes_detail = Column(Text, nullable=True)        # JSON string of multi-box dimensions

    # Pricing & Invoice
    courier_name = Column(String, nullable=True)
    service_name = Column(String, nullable=True)
    service_tier = Column(String, nullable=True, index=True)                          # EXPRESS, STANDARD, ECONOMY
    carrier_code = Column(String, nullable=True, index=True)                          # 3PL vendor code: DHL, FEDEX, ATLANTIC, etc.
    recommended_carrier_code = Column(String, nullable=True, index=True)              # System evaluated lowest cost vendor code
    recommended_courier_name = Column(String, nullable=True)                          # System evaluated lowest cost vendor name
    carrier_assignment_status = Column(String, default="pending_admin_approval", nullable=True, index=True) # pending_admin_approval, admin_assigned
    base_price = Column(Float, nullable=True)
    fuel_surcharge = Column(Float, nullable=True)
    remote_area_surcharge = Column(Float, default=0.0)
    medicine_surcharge = Column(Float, default=0.0)
    electronics_surcharge = Column(Float, default=0.0)
    is_remote_area = Column(Boolean, default=False)
    wallet_amount_used = Column(Float, default=0.0)
    gst = Column(Float, nullable=True)
    total_price = Column(Float, nullable=True)
    currency = Column(String, default="INR")
    invoice_number = Column(String, unique=True, index=True, nullable=True)

    # Operational Weight Verification & Evidence Photos
    verified_scale_weight = Column(Float, nullable=True)
    weight_mismatch_pct = Column(Float, nullable=True)
    scale_photo_url = Column(String, nullable=True)
    package_photo_url = Column(String, nullable=True)
    handover_photo_url = Column(String, nullable=True)

    # Booked vs Measured weights — preserved for weight-mismatch audit
    booked_chargeable_weight = Column(Float, nullable=True)   # captured at first doorstep weighing
    measured_actual_weight = Column(Float, nullable=True)      # doorstep actual weight
    measured_chargeable_weight = Column(Float, nullable=True)  # doorstep chargeable weight
    measured_at = Column(DateTime, nullable=True)

    # Estimated delivery
    estimated_days = Column(String, nullable=True)  # e.g. "3-5 business days"
    # A real date. `estimated_days` is free text ("2-4 working days") and
    # cannot be sorted, filtered or used for SLA reporting.
    estimated_delivery_date = Column(Date, nullable=True)

    # Status & tracking
    status = Column(String, default="booked")
    # Spec: "Every AWB must be unique. Duplicate AWB must be blocked and
    # enforced at database level." NULL stays allowed (not yet allocated).
    awb_number = Column(String, unique=True, index=True, nullable=True)
    carrier_awb = Column(String, nullable=True, index=True)  # External Carrier AWB/Tracking (e.g. DHL, FedEx, UPS)
    pickup_date = Column(String, nullable=True)
    pickup_slot = Column(String, nullable=True)

    # Payment
    pickup_notes = Column(Text, nullable=True)
    payment_mode = Column(String, default="prepaid_online")  # prepaid_online, cash_on_pickup, etc.
    payment_status = Column(String, default="pending")       # pending, paid, failed, refunded
    payment_id = Column(String, nullable=True)               # Gateway payment_id after capture
    payment_reference = Column(String, nullable=True)        # External reference / UTR

    # Which coupon was redeemed, if any. Discounts were previously validated
    # but never recorded against the booking and never consumed.
    coupon_code = Column(String, nullable=True)
    discount_amount = Column(Float, nullable=True)

    # Rider assignment
    assigned_rider_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    assigned_at = Column(DateTime, nullable=True)
    assignment_pending_reason = Column(String, nullable=True)

    # Pickup OTP customer confirmation code (Physical handover authorization)
    pickup_otp_hash = Column(String, nullable=True)
    pickup_otp_expires_at = Column(DateTime, nullable=True)
    pickup_otp_attempts = Column(Integer, default=0)
    is_pickup_otp_verified = Column(Boolean, default=False)
    pickup_verified_at = Column(DateTime, nullable=True)
    pickup_otp_resend_count = Column(Integer, default=0)
    pickup_otp_last_sent_at = Column(DateTime, nullable=True)

    # Cash-on-pickup customer confirmation code (spec 7.3, "OTP / Customer
    # Confirmation where supported"). Stored hashed, never in clear.
    cash_otp_hash = Column(String, nullable=True)
    cash_otp_expires_at = Column(DateTime, nullable=True)
    cash_otp_attempts = Column(Integer, default=0)
    cash_otp_resend_count = Column(Integer, default=0)
    cash_otp_last_sent_at = Column(DateTime, nullable=True)

    # Delivery OTP confirmation code
    delivery_otp_hash = Column(String, nullable=True)
    delivery_otp_expires_at = Column(DateTime, nullable=True)
    delivery_otp_attempts = Column(Integer, default=0)

    # WhatsApp / Notification Delivery Tracking
    whatsapp_pickup_status = Column(String, default="NOT_CONFIGURED")  # NOT_CONFIGURED | PENDING | SENT | FAILED
    whatsapp_pickup_msg_id = Column(String, nullable=True)
    whatsapp_pickup_error = Column(Text, nullable=True)

    razorpay_order_id = Column(String, nullable=True)        # Razorpay order_id created on our side

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    @property
    def is_address_pending(self) -> bool:
        """True while either side's address is still outstanding or incomplete."""
        from app.services.status_guard import is_shipment_address_pending
        pending, _ = is_shipment_address_pending(self)
        return pending

    @property
    def is_kyc_completed(self) -> bool:
        """True if customer KYC is approved or verified."""
        from sqlalchemy.orm import object_session
        from app.services.kyc_helper import is_shipment_kyc_completed
        sess = object_session(self)
        if not sess:
            return False
        return is_shipment_kyc_completed(sess, self)

    @property
    def is_payment_pending(self) -> bool:
        """True if payment is outstanding for the shipment."""
        from app.services.status_guard import is_shipment_payment_pending
        pending, _ = is_shipment_payment_pending(self, "picked_up")
        return pending

    @property
    def can_advance_status(self) -> bool:
        """True if all three advancement prerequisites (Address, KYC, Payment) are met."""
        return (not self.is_address_pending) and self.is_kyc_completed and (not self.is_payment_pending)

    @property
    def advancement_block_reasons(self) -> list:
        """List of human-readable reasons blocking status advancement."""
        reasons = []
        from app.services.status_guard import is_shipment_address_pending, is_shipment_payment_pending
        from sqlalchemy.orm import object_session
        from app.services.kyc_helper import is_shipment_kyc_completed
        addr_p, addr_r = is_shipment_address_pending(self)
        if addr_p:
            reasons.append(addr_r or "Address details are pending")
        sess = object_session(self)
        if sess and not is_shipment_kyc_completed(sess, self):
            reasons.append("Customer KYC verification is pending or not approved")
        pay_p, pay_r = is_shipment_payment_pending(self, "picked_up")
        if pay_p:
            reasons.append(pay_r or "Payment is pending")
        return reasons

    customer = relationship("User", foreign_keys=[customer_id], back_populates="shipments")
    assigned_rider = relationship("User", foreign_keys=[assigned_rider_id])
    tracking_events = relationship("TrackingEvent", back_populates="shipment", cascade="all, delete-orphan")
    support_tickets = relationship("SupportTicket", back_populates="shipment")
    documents = relationship("ShipmentDocument", back_populates="shipment", cascade="all, delete-orphan")
    release_gate = relationship("ReleaseGate", back_populates="shipment",
                                uselist=False, cascade="all, delete-orphan")
    pod = relationship("ProofOfDelivery", back_populates="shipment",
                       uselist=False, cascade="all, delete-orphan")
    ndr_reports = relationship("NonDeliveryReport", back_populates="shipment",
                               cascade="all, delete-orphan",
                               order_by="NonDeliveryReport.logged_at")
    cash_transactions = relationship("CashTransaction", back_populates="shipment",
                                     cascade="all, delete-orphan")
    exceptions = relationship("Exception_", back_populates="shipment",
                              cascade="all, delete-orphan")
    carrier_shipment = relationship("CarrierShipment", back_populates="shipment",
                                    uselist=False, cascade="all, delete-orphan")


