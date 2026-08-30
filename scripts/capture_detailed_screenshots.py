"""
UniEx ICMS — Client Demo Detailed Screenshot Capture Suite (Part 2).
Captures specific modals, tabs, and detailed views:
- Pending Pickups tab & modal
- Day-End Reconciliation P&L tab
- CRM Leads & Kanban Pipeline
- Super Admin Health & Integrations
- Field POD Sheet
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
        
        # Admin Context
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        print("\n[1/4] Logging into Admin Portal...")
        page.goto("http://localhost:3000/admin/login", wait_until="networkidle")
        time.sleep(1)
        page.fill("input[type='email']", "admin@uniex.in")
        page.fill("input[type='password']", "admin123456")
        page.click("button[type='submit']")
        page.wait_for_load_state("networkidle")
        time.sleep(2)
        if "/admin" not in page.url:
            page.goto("http://localhost:3000/admin", wait_until="networkidle")
            time.sleep(2)

        # 1. Pending Pickups Tab
        print("  - Capturing Pending Pickups...")
        pending_btn = page.query_selector("button:has-text('Pending Pickups')")
        if pending_btn:
            pending_btn.click()
            time.sleep(2)
            save_shots(page, "06_pending_pickup")

            # Try opening Assign Pickup modal
            assign_btn = page.query_selector("button:has-text('Assign Rider')") or page.query_selector("button:has-text('Assign')")
            if assign_btn:
                assign_btn.click()
                time.sleep(1)
                save_shots(page, "07_pickup_assignment")
                # Close modal if open
                close_btn = page.query_selector("button:has-text('Cancel')") or page.query_selector("button:has-text('Close')")
                if close_btn:
                    close_btn.click()
                    time.sleep(0.5)

        # 2. Day-End Report Tab (P&L)
        print("  - Capturing Day-End Reconciliation (P&L)...")
        day_end_btn = page.query_selector("button:has-text('Day-End Report')") or page.query_selector("button:has-text('Day-End')")
        if day_end_btn:
            day_end_btn.click()
            time.sleep(2)
            save_shots(page, "13_pnl")

        # 3. CRM Leads & Pipeline Tab
        print("  - Capturing CRM Leads & Pipeline...")
        crm_btn = page.query_selector("button:has-text('CRM')") or page.query_selector("button:has-text('Leads')")
        if crm_btn:
            crm_btn.click()
            time.sleep(2)
            save_shots(page, "15_crm_pipeline")

        # 4. Super Admin Subroutes (Tenants, Integrations, System Health)
        print("\n[2/4] Logging into Super Admin Portal...")
        super_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        super_page = super_ctx.new_page()
        super_page.goto("http://localhost:3000/superadmin/login", wait_until="networkidle")
        time.sleep(1)
        super_page.fill("input[type='email']", "superadmin@uniex.in")
        super_page.fill("input[type='password']", "admin123456")
        super_page.click("button[type='submit']")
        super_page.wait_for_load_state("networkidle")
        time.sleep(2)
        
        super_page.goto("http://localhost:3000/super-admin", wait_until="networkidle")
        time.sleep(2)
        save_shots(super_page, "14_superadmin")

        # 5. Mobile POD Sheet
        print("\n[3/4] Capturing Mobile Field Executive POD Sheet...")
        mobile_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
        mobile_page = mobile_ctx.new_page()
        mobile_page.goto("http://localhost:3000/delivery", wait_until="networkidle")
        time.sleep(1)
        if "login" in mobile_page.url:
            mobile_page.fill("input[type='email']", "pickup1@uniex.in")
            mobile_page.fill("input[type='password']", "admin123456")
            mobile_page.click("button[type='submit']")
            mobile_page.wait_for_load_state("networkidle")
            time.sleep(2)
            if "/delivery" not in mobile_page.url:
                mobile_page.goto("http://localhost:3000/delivery", wait_until="networkidle")
                time.sleep(2)

        # Look for a POD button on delivery tab
        delivery_tab = mobile_page.query_selector("button:has-text('Delivery')")
        if delivery_tab:
            delivery_tab.click()
            time.sleep(1)
            pod_btn = mobile_page.query_selector("button:has-text('Record POD')") or mobile_page.query_selector("button:has-text('Deliver')")
            if pod_btn:
                pod_btn.click()
                time.sleep(1)
                save_shots(mobile_page, "11_pod")

        print("\n[4/4] Detailed screenshots completed!")
        browser.close()

if __name__ == "__main__":
    run()
