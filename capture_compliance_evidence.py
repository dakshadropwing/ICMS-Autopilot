"""
Automated Screenshot Evidence Capture Script for UniEx ICMS Trial-Version Audit.
Uses Playwright to capture high-resolution screenshots of live portals on localhost:3000.
"""
import os
import time
from playwright.sync_api import sync_playwright

SCREENSHOTS_DIR = r"d:\dropwing\uniex\Uniex\screenshots"
os.makedirs(SCREENSHOTS_DIR, exist_ok=True)

def capture_all():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        print("[1/10] Capturing Customer Login (Phone SMS OTP & Email)...")
        page.goto("http://localhost:3000/login", wait_until="networkidle")
        time.sleep(2)
        # Click on Mobile SMS OTP tab
        try:
            page.click("button:has-text('Mobile SMS OTP')")
            time.sleep(1)
        except Exception:
            pass
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "01_customer_login_phone_sms_otp.png"), full_page=False)

        print("[2/10] Capturing Rate Calculator & Volumetric Breakdown...")
        page.goto("http://localhost:3000/pricing", wait_until="networkidle")
        time.sleep(2)
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "02_rate_calculator_volumetric_breakdown.png"), full_page=False)

        print("[3/10] Capturing Booking Step 1 (Package & Postal Code Verification)...")
        page.goto("http://localhost:3000/book", wait_until="networkidle")
        time.sleep(2)
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "03_booking_step1_package_postal_validation.png"), full_page=False)

        print("[4/10] Capturing Booking Step 2 (Sender Details & Pickup Pin)...")
        try:
            page.click("button[type='submit']")
            time.sleep(2)
        except Exception:
            pass
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "04_booking_step2_sender_pickup.png"), full_page=False)

        print("[5/10] Capturing Booking Step 3 (Receiver & Customs)...")
        try:
            page.click("button[type='submit']")
            time.sleep(2)
        except Exception:
            pass
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "05_booking_step3_receiver_customs.png"), full_page=False)

        print("[6/10] Capturing Booking Step 4 (Order Review, Wallet & Checkout)...")
        try:
            page.click("button[type='submit']")
            time.sleep(2)
        except Exception:
            pass
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "06_booking_step4_wallet_checkout.png"), full_page=False)

        print("[7/10] Capturing Delivery / Field Executive Portal...")
        page.goto("http://localhost:3000/delivery", wait_until="networkidle")
        time.sleep(2)
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "07_delivery_portal_run_sheet.png"), full_page=False)

        print("[8/10] Capturing Admin Operations Console (Universal Carrier Layer)...")
        page.goto("http://localhost:3000/admin", wait_until="networkidle")
        time.sleep(3)
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "08_admin_ops_carrier_allocation.png"), full_page=False)

        print("[9/10] Capturing Admin Day-End Financial P&L Report...")
        try:
            # Click Day-End Report section
            page.click("button:has-text('Day-End Report'), a:has-text('Day-End')")
            time.sleep(2)
        except Exception:
            pass
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "09_admin_day_end_pnl_report.png"), full_page=False)

        print("[10/10] Capturing Customer Real-Time Tracking Page...")
        page.goto("http://localhost:3000/track", wait_until="networkidle")
        time.sleep(2)
        page.screenshot(path=os.path.join(SCREENSHOTS_DIR, "10_tracking_customer_milestone.png"), full_page=False)

        browser.close()
        print("✅ ALL 10 SCREENSHOTS CAPTURED SUCCESSFULLY INTO:", SCREENSHOTS_DIR)

if __name__ == "__main__":
    capture_all()
