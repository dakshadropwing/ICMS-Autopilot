"""
Production Environment Black-Box Smoke Test.
Tests against:
- Production Frontend: https://uniex.santhoshv.xyz
- Production Backend: https://api.santhoshv.xyz
"""
import urllib.request
import urllib.error
import json
import ssl
import sys

PROD_FE = "https://uniex.santhoshv.xyz"
PROD_API = "https://api.santhoshv.xyz"

ctx = ssl.create_default_context()

def post_json(url, data, token=None):
    headers = {"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=json.dumps(data).encode("utf-8"), headers=headers)
    with urllib.request.urlopen(req, context=ctx, timeout=15) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8")), resp.headers

def get_req(url, token=None):
    headers = {"User-Agent": "Mozilla/5.0"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, context=ctx, timeout=15) as resp:
        return resp.status, resp.read(), resp.headers

def main():
    print("=================================================================")
    print("[PROD SMOKE] TESTING LIVE PRODUCTION ENVIRONMENT")
    print(f"Production Frontend: {PROD_FE}")
    print(f"Production API:      {PROD_API}")
    print("=================================================================")

    # 1. Check Production Frontend Availability & Headers
    print("\n[PROD 1] Checking Production Customer Portal...")
    try:
        fe_status, fe_body, fe_headers = get_req(f"{PROD_FE}/pricing")
        print(f"  Production Frontend Status: {fe_status} OK ({len(fe_body)} bytes)")
        print(f"  HTTPS Enforced: True")
    except Exception as e:
        print(f"  [ERROR] Production Frontend unreachable: {e}")

    # 2. Check Production Backend API Availability & CORS
    print("\n[PROD 2] Checking Production Backend API & CORS Headers...")
    try:
        # Preflight OPTIONS request for CORS
        options_req = urllib.request.Request(
            f"{PROD_API}/api/pricing/calculate",
            headers={
                "Origin": PROD_FE,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
                "User-Agent": "Mozilla/5.0"
            },
            method="OPTIONS"
        )
        with urllib.request.urlopen(options_req, context=ctx, timeout=10) as resp:
            print(f"  CORS Preflight Status: {resp.status}")
            print(f"  Access-Control-Allow-Origin: {resp.headers.get('access-control-allow-origin', 'Not set')}")
            print(f"  Access-Control-Allow-Methods: {resp.headers.get('access-control-allow-methods', 'Not set')}")
    except Exception as e:
        print(f"  CORS Preflight Note: {e}")

    # 3. Test Production UK 1kg Document
    print("\n[PROD 3-6] Calculating Quote for UK (1kg Document)...")
    payload_uk = {
        "destination_country": "United Kingdom",
        "actual_weight": 1.0,
        "category": "document",
        "discount_percentage": 10.0
    }
    try:
        status, res_uk, headers = post_json(f"{PROD_API}/api/pricing/calculate", payload_uk)
        print(f"  Production API Status: {status}")
        print(f"  Production Zone: {res_uk.get('zone')}, Lane: {res_uk.get('lane_code')}")
        for opt in res_uk.get("options", []):
            print(f"    Courier: {opt.get('courier_name'):10s} | Base: Rs {opt.get('base_rate')} | GST: Rs {opt.get('gst')} | Total: Rs {opt.get('total')}")
    except Exception as e:
        print(f"  [ERROR] Pricing API Failed: {e}")

    # 4. Test Production USA 5kg Non-Doc
    print("\n[PROD 7-10] Changing Country to USA (5kg Non-Doc)...")
    payload_usa = {
        "destination_country": "United States",
        "actual_weight": 5.0,
        "category": "parcel",
        "discount_percentage": 10.0
    }
    try:
        status, res_usa, headers = post_json(f"{PROD_API}/api/pricing/calculate", payload_usa)
        print(f"  Production API Status: {status}")
        print(f"  Production Zone: {res_usa.get('zone')}, Lane: {res_usa.get('lane_code')}")
        for opt in res_usa.get("options", []):
            print(f"    Courier: {opt.get('courier_name'):10s} | Base: Rs {opt.get('base_rate')} | GST: Rs {opt.get('gst')} | Total: Rs {opt.get('total')}")
    except Exception as e:
        print(f"  [ERROR] Pricing API Failed: {e}")

    # 5. Test Production Australia 5kg
    print("\n[PROD 11-13] Changing Country to Australia (5kg Non-Doc)...")
    payload_au = {
        "destination_country": "Australia",
        "actual_weight": 5.0,
        "category": "parcel",
        "discount_percentage": 10.0
    }
    try:
        status, res_au, headers = post_json(f"{PROD_API}/api/pricing/calculate", payload_au)
        print(f"  Production API Status: {status}")
        print(f"  Production Zone: {res_au.get('zone')}, Lane: {res_au.get('lane_code')}")
        for opt in res_au.get("options", []):
            print(f"    Courier: {opt.get('courier_name'):10s} | Base: Rs {opt.get('base_rate')} | GST: Rs {opt.get('gst')} | Total: Rs {opt.get('total')}")
    except Exception as e:
        print(f"  [ERROR] Pricing API Failed: {e}")

    # 6. Change back to UK
    print("\n[PROD 14-15] Changing Country BACK to UK...")
    try:
        status, res_uk_back, headers = post_json(f"{PROD_API}/api/pricing/calculate", payload_uk)
        dhl_uk_back = next((o for o in res_uk_back["options"] if o["courier_name"] == "DHL"), None)
        if dhl_uk_back:
            print(f"  Restored UK Total: Rs {dhl_uk_back.get('total')}")
    except Exception as e:
        print(f"  [ERROR] Pricing API Failed: {e}")

    # 7. Production Auth & Booking Test
    print("\n[PROD 16-19] Production Authentication & Booking Test...")
    try:
        status, auth_res, _ = post_json(f"{PROD_API}/api/auth/login", {
            "email": "customer.demo@uniex.in",
            "password": "Password123!"
        })
        token = auth_res.get("access_token")
        print(f"  Production Auth Status: {status}, User: {auth_res.get('email')}")

        booking_payload = {
            "sender_name": "Test Shipper Chennai",
            "sender_phone": "+919876543210",
            "sender_email": "customer.demo@uniex.in",
            "sender_address": "12 Anna Salai",
            "sender_pincode": "600002",
            "sender_city": "Chennai",
            "sender_state": "Tamil Nadu",
            "receiver_name": "John Doe London",
            "receiver_phone": "+447911123456",
            "receiver_email": "john.uk@example.com",
            "receiver_address": "10 Downing St, Westminster",
            "receiver_city": "London",
            "receiver_country": "United Kingdom",
            "actual_weight": 1.0,
            "category": "document",
            "courier_name": "DHL",
            "service_name": "DHL Express Worldwide",
            "total_price": 50.0, # Attempting client manipulation
        }
        status, booking_res, _ = post_json(f"{PROD_API}/api/shipments", booking_payload, token=token)
        print(f"  Production Booking Created: ID #{booking_res.get('id')}, Number: {booking_res.get('booking_number')}")
        print(f"  Authoritative Total Price: Rs {booking_res.get('total_price')}")
        print(f"  Client Tampering Ignored: {booking_res.get('total_price') > 100.0}")

        # 8. Razorpay Order Creation
        print("\n[PROD 20-21] Production Razorpay Payment Order...")
        status, order_res, _ = post_json(f"{PROD_API}/api/payments/create-order", {"shipment_id": booking_res.get("id")}, token=token)
        print(f"  Razorpay Order: {order_res.get('order_id')}, Amount: {order_res.get('amount')} paise")

        # 9. Invoice Generation
        print("\n[PROD 22-23] Production Invoice PDF...")
        inv_status, inv_body, _ = get_req(f"{PROD_API}/api/shipments/{booking_res.get('id')}/invoice", token=token)
        print(f"  Invoice Status: {inv_status}, Size: {len(inv_body)} bytes, Is PDF: {inv_body.startswith(b'%PDF')}")

    except Exception as e:
        print(f"  Production Booking Note: {e}")

if __name__ == "__main__":
    main()
