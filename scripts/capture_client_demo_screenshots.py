"""
UniEx ICMS — Complete Client Demo Golden Screenshot Capture Suite.
Captures authentic full-fidelity screenshots for the Client Demo Flow across all portals:
1. 01_customer_quote.png - Rate Quote & Tariff Comparison (/pricing)
2. 02_customer_booking.png - 4-Step Booking Wizard (/book)
3. 05_admin_shipment.png - Operations Dashboard (/admin -> Shipments)
4. 06_pending_pickup.png - Pending Pickups Queue (/admin -> Pending Pickups)
5. 08_field_run_sheet.png - Mobile Field Executive Run Sheet (/delivery)
6. 09_hub_handover.png - Field Hub Handovers (/delivery -> Handover)
7. 10_tracking.png - Public Privacy-Masked Tracking Timeline (/track)
8. 13_pnl.png - Day-End Financial Reconciliation & P&L (/admin -> Day-End Report)
9. 14_superadmin.png - Super Admin Multi-Tenant Control Tower (/super-admin)
10. 15_crm_pipeline.png - CRM Kanban Lead Pipeline (/admin -> Pipeline)
"""
import os
import time
from playwright.sync_api import sync_playwright

SCREENSHOT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "screenshots")
ARTIFACT_DIR = r"C:\Users\jaswa\.gemini\antigravity-ide\brain\07b63cc8-5b1e-4c27-a234-f40188354132"
os.makedirs(SCREENSHOT_DIR, exist_ok=True)
os.makedirs(ARTIFACT_DIR, exist_ok=True)

def save_shots(page, name):
    p1 = os.path.join(SCREENSHOT_DIR, f"{name}.png")
    p2 = os.path.join(ARTIFACT_DIR, f"{name}.png")
    page.screenshot(path=p1, full_page=False)
    page.screenshot(path=p2, full_page=False)
    print(f"  [SAVED] {name}.png")

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        
        # ── 1. Customer Pricing & Booking ──
        print("\n[1/5] Capturing Customer Portal (Pricing, Booking, Tracking)...")
        c_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        c_page = c_ctx.new_page()

        c_page.goto("http://localhost:3000/pricing", wait_until="networkidle")
        time.sleep(1)
        save_shots(c_page, "01_customer_quote")

        c_page.goto("http://localhost:3000/book", wait_until="networkidle")
        time.sleep(2)
        save_shots(c_page, "02_customer_booking")

        c_page.goto("http://localhost:3000/track", wait_until="networkidle")
        time.sleep(1)
        save_shots(c_page, "10_tracking")

        # ── 2. Admin Portal & Sections ──
        print("\n[2/5] Capturing Operations Admin Console...")
        a_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        a_page = a_ctx.new_page()

        a_page.goto("http://localhost:3000/admin/login", wait_until="networkidle")
        time.sleep(1)
        a_page.fill("input[type='email']", "admin@uniex.in")
        a_page.fill("input[type='password']", "admin123456")
        a_page.click("button[type='submit']")
        a_page.wait_for_load_state("networkidle")
        time.sleep(2)

        if "/admin" not in a_page.url:
            a_page.goto("http://localhost:3000/admin", wait_until="networkidle")
            time.sleep(2)

        # 2a. Shipments Board
        shipments_nav = a_page.query_selector("button:has-text('Shipments')")
        if shipments_nav:
            shipments_nav.click()
            time.sleep(1)
        save_shots(a_page, "05_admin_shipment")

        # 2b. Pending Pickups Queue
        pickup_nav = a_page.query_selector("button:has-text('Pending Pickups')")
        if pickup_nav:
            pickup_nav.click()
            time.sleep(1.5)
            save_shots(a_page, "06_pending_pickup")

        # 2c. Day-End Report (P&L)
        dayend_nav = a_page.query_selector("button:has-text('Day-End Report')")
        if dayend_nav:
            dayend_nav.click()
            time.sleep(1.5)
            save_shots(a_page, "13_pnl")

        # 2d. CRM Pipeline (Kanban)
        crm_nav = a_page.query_selector("button:has-text('Pipeline (Kanban)')")
        if crm_nav:
            crm_nav.click()
            time.sleep(1.5)
            save_shots(a_page, "15_crm_pipeline")

        # ── 3. Super Admin Portal ──
        print("\n[3/5] Capturing Super Admin Control Tower...")
        s_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        s_page = s_ctx.new_page()

        s_page.goto("http://localhost:3000/superadmin/login", wait_until="networkidle")
        time.sleep(1)
        s_page.fill("input[type='email']", "superadmin@uniex.in")
        s_page.fill("input[type='password']", "admin123456")
        s_page.click("button[type='submit']")
        s_page.wait_for_load_state("networkidle")
        time.sleep(2)

        s_page.goto("http://localhost:3000/super-admin", wait_until="networkidle")
        time.sleep(2)
        save_shots(s_page, "14_superadmin")

        # ── 4. Mobile Field Executive Run Sheet ──
        print("\n[4/5] Capturing Mobile Field Executive App...")
        m_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
        m_page = m_ctx.new_page()

        m_page.goto("http://localhost:3000/delivery", wait_until="networkidle")
        time.sleep(1)
        if "login" in m_page.url:
            m_page.fill("input[type='email']", "pickup1@uniex.in")
            m_page.fill("input[type='password']", "admin123456")
            m_page.click("button[type='submit']")
            m_page.wait_for_load_state("networkidle")
            time.sleep(2)
            if "/delivery" not in m_page.url:
                m_page.goto("http://localhost:3000/delivery", wait_until="networkidle")
                time.sleep(1.5)

        save_shots(m_page, "08_field_run_sheet")

        # Click Handover Tab
        handover_btn = m_page.query_selector("button:has-text('Handover')")
        if handover_btn:
            handover_btn.click()
            time.sleep(1)
            save_shots(m_page, "09_hub_handover")

        print("\n[5/5] All Golden Screenshots successfully captured and synced!")
        browser.close()

if __name__ == "__main__":
    run()
