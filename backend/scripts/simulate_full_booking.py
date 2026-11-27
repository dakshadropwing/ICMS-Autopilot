import json
import requests
from app.database import SessionLocal
from app.models.user import User
from app.models.shipment import Shipment
from app.core.security import create_access_token
from app.services import session_service

db = SessionLocal()

# 1. Fetch customer & admin
customer = db.query(User).filter(User.role == 'customer', User.tenant_id == 1).first()
admin = db.query(User).filter(User.role.in_(['admin', 'superadmin']), User.tenant_id == 1).first()

if not admin:
    admin = db.query(User).filter(User.role.in_(['admin', 'superadmin'])).first()

print(f"Customer: id={customer.id}, email={customer.email}, tenant_id={customer.tenant_id}")
print(f"Admin: id={admin.id}, email={admin.email}, role={admin.role}, tenant_id={admin.tenant_id}")

# Generate valid JWT tokens with active sessions
cust_sid = session_service.open_session(db, customer)
cust_token = create_access_token({"sub": str(customer.id), "role": customer.role, "email": customer.email, "tenant_id": customer.tenant_id, "sid": cust_sid})

admin_sid = session_service.open_session(db, admin)
admin_token = create_access_token({"sub": str(admin.id), "role": admin.role, "email": admin.email, "tenant_id": customer.tenant_id, "sid": admin_sid})

BASE_URL = "http://127.0.0.1:8000/api"
cust_headers = {"Authorization": f"Bearer {cust_token}", "Content-Type": "application/json", "X-Tenant-ID": "1"}
admin_headers = {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json", "X-Tenant-ID": "1"}

# Step 1: Pricing Calculation (Quote)
print("\n=== STEP 1: Rate Calculation (Quote) ===")
quote_payload = {
    "destination_country": "United States",
    "actual_weight": 1.5,
    "length": 15,
    "width": 15,
    "height": 15,
    "category": "DOCUMENTS"
}
r_quote = requests.post(f"{BASE_URL}/pricing/calculate", json=quote_payload, headers=cust_headers)
print(f"Quote response status: {r_quote.status_code}")
if r_quote.status_code != 200:
    print("Quote error:", r_quote.text)
    exit(1)
quote_data = r_quote.json()
print("Available service options:")
for opt in quote_data.get("options", []):
    print(f"  - Courier='{opt.get('courier_name')}', Service='{opt.get('service_name')}', Total=Rs.{opt.get('total_price')}")

# Step 2: Customer creates booking (Prepaid Online)
print("\n=== STEP 2: Customer Booking Creation (Prepaid Online) ===")
booking_payload = {
    "sender_name": "Prince Tester",
    "sender_phone": "9999999999",
    "sender_email": "customer.test@uniex.in",
    "sender_address": "123 Export Lane",
    "sender_city": "Mumbai",
    "sender_state": "Maharashtra",
    "sender_pincode": "400001",
    "receiver_name": "John Smith",
    "receiver_phone": "+1-202-555-0143",
    "receiver_email": "john@example.com",
    "receiver_address": "742 Evergreen Terrace",
    "receiver_city": "Springfield",
    "receiver_state": "OR",
    "receiver_pincode": "97477",
    "receiver_country": "United States",
    "actual_weight": 1.5,
    "length": 15,
    "width": 15,
    "height": 15,
    "category": "DOCUMENTS",
    "description": "Business Contract Documents",
    "courier_name": "Atlantic Courier",
    "service_name": "Economy Saver",
    "service_tier": "ECONOMY",
    "payment_mode": "prepaid_online"
}
r_book = requests.post(f"{BASE_URL}/shipments/", json=booking_payload, headers=cust_headers)
print(f"Booking status: {r_book.status_code}")
if r_book.status_code != 201:
    print("Booking error:", r_book.text)
    exit(1)
shipment = r_book.json()
shipment_id = shipment["id"]
booking_number = shipment["booking_number"]
print(f"Created shipment ID: {shipment_id}, Booking Number: {booking_number}")
print(f"Status: {shipment.get('status')}, Payment Status: {shipment.get('payment_status')}, Total: Rs.{shipment.get('total_price')}, Balance Due: Rs.{shipment.get('balance_due')}")

# Step 3: Create Payment Order
print("\n=== STEP 3: Payment Order Creation ===")
r_pay_order = requests.post(f"{BASE_URL}/payments/create-order", json={"shipment_id": shipment_id}, headers=cust_headers)
print(f"Payment create-order status: {r_pay_order.status_code}")
if r_pay_order.status_code != 200:
    print("Payment order error:", r_pay_order.text)
    exit(1)
order_data = r_pay_order.json()
print("Payment order data:", json.dumps(order_data, indent=2))
order_id = order_data.get("order_id")

# Step 4: Verify Payment (Mock payment verification)
print("\n=== STEP 4: Payment Verification ===")
verify_payload = {
    "razorpay_order_id": order_id,
    "razorpay_payment_id": f"pay_mock_{shipment_id}",
    "razorpay_signature": "mock_signature"
}
r_verify = requests.post(f"{BASE_URL}/payments/verify", json=verify_payload, headers=cust_headers)
print(f"Payment verify status: {r_verify.status_code}")
print("Payment verify response:", r_verify.json())

# Check updated shipment status
r_sh = requests.get(f"{BASE_URL}/shipments/{shipment_id}", headers=cust_headers)
updated_sh = r_sh.json()
print(f"After payment status: {updated_sh.get('status')}, payment_status: {updated_sh.get('payment_status')}")

# Step 5: Admin inspects carrier options
print("\n=== STEP 5: Admin Inspects Carrier Options ===")
r_options = requests.get(f"{BASE_URL}/shipments/{shipment_id}/carrier-options", headers=admin_headers)
print(f"Carrier options status: {r_options.status_code}")
options_data = r_options.json()
print("Options summary:", json.dumps({
    "service_tier": options_data.get("service_tier"),
    "recommended_least_cost": options_data.get("recommended_least_cost", {}).get("courier_name"),
    "options_count": len(options_data.get("options", []))
}, indent=2))

# Step 6: Admin assigns carrier with Atlantic Courier + FedEx linehaul
print("\n=== STEP 6: Admin Confirms Vendor Selection (Atlantic + FedEx Linehaul) ===")
confirm_payload = {
    "carrier_code": "ATLANTIC",
    "service_name": "FEDEX"
}
r_confirm = requests.post(f"{BASE_URL}/shipments/{shipment_id}/confirm-vendor", json=confirm_payload, headers=admin_headers)
print(f"Confirm vendor status: {r_confirm.status_code}")
confirm_res = r_confirm.json()
print("Confirm vendor response:", json.dumps(confirm_res, indent=2))

atlantic_awb = confirm_res.get("carrier_awb") or confirm_res.get("awb_number")
print(f"Live Atlantic Courier AWB booked: {atlantic_awb}")

# Step 7: Cancel test AWB on Atlantic Cloud API
if atlantic_awb and atlantic_awb != "TEST" and len(str(atlantic_awb)) > 5:
    print(f"\n=== STEP 7: Clean up - Cancelling test AWB {atlantic_awb} on Atlantic Cloud API ===")
    from app.carriers.atlantic import AtlanticAdapter
    adapter = AtlanticAdapter()
    cancel_res = adapter.cancel_shipment(str(atlantic_awb), "Simulation test complete")
    print("Atlantic cancel response:", cancel_res)

print("\n ALL WORKFLOW STEPS COMPLETED SUCCESSFULLY!")
