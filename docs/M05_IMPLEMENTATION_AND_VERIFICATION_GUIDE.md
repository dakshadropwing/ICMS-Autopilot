# Module M05: Hub UI — Barcode/AWB Scanning, Scale Integration & Discrepancy Alert Modal
## Implementation & Verification Guide

---

### Executive Overview

This document details the implementation and verification procedures for **Module M05: Operations Hub Inbound Desk ([M05-FE] Jira UX-36)** in accordance with the [Project Master Specification & 2-Day Plan](file:///e:/uniex.in/PROJECT_MASTER_SPECIFICATION_AND_2DAY_PLAN.pdf) (Sections 2.5 and 4.1).

#### Formal Acceptance Criteria (Gherkin)
```gherkin
Scenario: Hub inward scanning
  Given a hub manager scanning an arriving shipment AWB
  When actual weight is submitted via the inward desk
  Then the shipment moves to 'weight_verified' and package photo is attached to record
```

#### Core Capabilities Delivered
1. **Inbound Bag & AWB Camera/Barcode Scanner** (`CameraBagScannerModal`): High-tech optical viewfinder with animated red laser sweep line, corner aiming crosshairs, zero-dependency Web Audio API acoustic feedback (`playScanBeep`), quick-select arriving bag queue, and USB handheld laser scanner integration.
2. **Calibrated Digital Scale Integration**: Real-time simulated RS-232 / USB bench scale terminal with live LCD readout, tare/zero offset capability, single-click weight locking, and manual entry fallback.
3. **Automatic >10% Discrepancy Warning**: Instant calculation of weight divergence ($\text{divergence} = \frac{\text{actual} - \text{booked}}{\text{booked}} \times 100\%$) and automatic threshold alerting whenever divergence exceeds $+10\%$, calculating estimated freight balance due.
4. **Operations Authorization Modal** (`WeightDiscrepancyAlertModal`): Mandatory authorization gate before advancing past 10% discrepancy:
   - **Option 1 (Recommended)**: *"Assess Balance Due & Bill Customer"* (`charge_customer`) — logs automated `weight_mismatch` exception, recalculates freight, and triggers shipper payment notification.
   - **Option 2**: *"Operations Override / Waive Difference"* (`ops_override`) — requires mandatory operational justification audit note.
5. **Universal Status Advancement**: Transitions shipment from `picked_up` / `confirmed` to `'weight_verified'` and attaches the inward package photo to `package_photo_url` and `handover_photo_url`.

---

### File Modifications & Architectural Manifest

```
├── backend/
│   ├── app/
│   │   ├── api/hubs.py                 # Added /{hub_id}/inward endpoint, weight_mismatch exception logger, & photo attachment
│   │   ├── schemas/hub.py              # Extended HubHandoverIn with discrepancy_action, discrepancy_reason, package_photo_url
│   │   └── services/shipment_service.py# Updated VALID_TRANSITIONS to allow inwarding directly from booked and confirmed
│   └── tests/
│       └── test_hub_inward_m05.py      # Automated E2E test suite covering inward scan, >10% discrepancy, & ops override
├── packages/
│   ├── api-client/
│   │   └── src/types.ts                # Updated HubHandoverPayload with discrepancy_action, discrepancy_reason, package_photo_url
│   └── tenant-config/
│       └── src/provider.tsx            # Hardened multi-tenant provider pre-sync & numeric ID guards
└── apps/admin/src/components/hub/
    └── HubWorkspace.tsx                # Added playScanBeep, CameraBagScannerModal, WeightDiscrepancyAlertModal, & upgraded HubHandoverModal
```

---

### Key Technical Implementations

#### 1. Audio Synthesis Engine (`playScanBeep`)
Implemented zero-asset acoustic feedback using the browser's native `AudioContext`:
```typescript
function playScanBeep(frequency = 950, durationMs = 120, type: OscillatorType = 'sine') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // Silent fallback if AudioContext is unsupported or blocked
  }
}
```

#### 2. Discrepancy Calculation & Threshold Enforcement
In [HubWorkspace.tsx](file:///e:/uniex.in/apps/admin/src/components/hub/HubWorkspace.tsx):
- **Booked Weight**: `bookedWeight = Number(shipment.chargeable_weight || shipment.actual_weight || 1.0)`
- **Parsed Weight**: `parsedWeight = parseFloat(scaleWeight) || 0`
- **Divergence**: `divergencePct = bookedWeight > 0 ? ((parsedWeight - bookedWeight) / bookedWeight) * 100 : 0`
- **Threshold**: `exceeds10Percent = divergencePct > 10.0`
- **Balance Due Estimate**: `balanceDue = Math.round((parsedWeight - bookedWeight) * ratePerKg)`

When `exceeds10Percent` is `true`, standard submit is intercepted and opens the `WeightDiscrepancyAlertModal`.

#### 3. Backend Inward Endpoint & Exception Logging
In [backend/app/api/hubs.py](file:///e:/uniex.in/backend/app/api/hubs.py):
```python
@router.post("/{hub_id}/inward", response_model=ShipmentAdminOut)
@router.post("/{hub_id}/handover", response_model=ShipmentAdminOut)
def record_hub_handover(
    hub_id: int,
    body: HubHandoverIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    ...
    if body.verified_scale_weight and body.verified_scale_weight > 0:
        booked_w = float(shipment.chargeable_weight or shipment.actual_weight or 1.0)
        divergence_pct = round(abs(body.verified_scale_weight - booked_w) / booked_w * 100.0, 2)
        shipment.verified_scale_weight = body.verified_scale_weight
        shipment.actual_weight = body.verified_scale_weight
        shipment.weight_mismatch_pct = divergence_pct

        if body.verified_scale_weight > booked_w * 1.10:
            from app.models.cash import Exception_
            detail_msg = f"Inward scale weight ({body.verified_scale_weight:.2f} kg) exceeds booked weight ({booked_w:.2f} kg) by {divergence_pct}%."
            if body.discrepancy_action:
                detail_msg += f" Action: {body.discrepancy_action}. Reason: {body.discrepancy_reason or 'Ops confirmed'}"
            db.add(Exception_(
                exception_type="weight_mismatch",
                severity="medium",
                shipment_id=shipment.id,
                title=f"Weight Mismatch on {shipment.booking_number}",
                detail=detail_msg,
            ))
```

---

### Verification Procedures

Follow these automated and manual verification procedures to confirm all requirements are met.

#### A. Automated Backend Test Suite
Run the dedicated M05 test suite in PowerShell:
```powershell
$env:PYTHONPATH="backend"
backend\venv\Scripts\python.exe -m pytest backend/tests/test_hub_inward_m05.py backend/tests/test_hub_management.py -v
```

**Expected Result:**
```
backend\tests\test_hub_inward_m05.py::test_hub_inward_scanning_moves_to_weight_verified_and_attaches_photo PASSED
backend\tests\test_hub_inward_m05.py::test_hub_inward_weight_discrepancy_over_10_percent_logs_exception PASSED
backend\tests\test_hub_inward_m05.py::test_hub_inward_ops_override_discrepancy PASSED
backend\tests\test_hub_management.py ................. [100%]
============================= 20 passed in 15.71s =============================
```

#### B. Frontend Typecheck and Production Build
Build the shared client and admin application to verify zero compilation errors:
```powershell
pnpm --filter @uniex/api-client build
pnpm --filter @uniex/admin-app build
```

**Expected Result:**
```
✓ Compiled successfully in 3.4s
✓ Generating static pages using 15 workers (59/59) in 909ms
```

---

#### C. Manual Interactive UI Verification (Step-by-Step)

1. **Launch the Development Servers**:
   - Backend:
     ```powershell
     $env:PYTHONPATH="backend"
     backend\venv\Scripts\uvicorn app.main:app --reload --port 8000
     ```
   - Admin Frontend:
     ```powershell
     pnpm --filter @uniex/admin-app dev
     ```

2. **Access Hub Workspace**:
   - Open browser at `http://localhost:3000/hubs/1` (or whichever Hub ID is active).
   - In Tab 1: **"Handover & Inward"**, observe the counter status banner:
     > *"Inward Counter Active: X inbound bags arriving for hub verification."*

3. **Verify Optical Camera / Barcode Bag Scanner**:
   - Click the green **"Camera Scanner"** button next to the AWB search bar.
   - Observe the scanning viewfinder:
     - Reticle with corner crosshairs.
     - Animated red laser scanline moving vertically.
     - Active arriving bags queue displayed below the viewfinder.
   - Enter an AWB or click **"Scan Inward"** on any arriving shipment.
   - **Verification**: Notice the two-tone audio confirmation chime (`playScanBeep`) and the immediate opening of the Inward Desk modal.

4. **Verify Live Electronic Scale & Tare**:
   - In the modal, locate **"3. Calibrated Scale Weigh Input"**.
   - Switch between **"Live Digital Scale"** and **"Manual Entry"**.
   - Click **"Tare / Zero"** — observe reading resetting to `0.00 KG` and returning to stable tare.
   - Click **"Lock Weight"** — observe value transferring instantly into the verified weight field with a beep sound.

5. **Verify Automatic >10% Discrepancy Warning**:
   - In the scale section, click **"Simulate +25% Overweight"** (or type a weight 25% higher than the declared booked weight).
   - Observe the yellow/amber alert banner:
     > *"Automatic Threshold Warning: Weight Diverges by >10% (+25.0%). Submitting will prompt for operational confirmation or customer billing authorization."*
   - Observe the recalculated freight balance due (e.g. `₹500 Balance Due`).

6. **Verify Discrepancy Authorization Gate**:
   - Click **"Review Discrepancy & Inward"**.
   - The **"Weight Discrepancy Authorization & Alert"** modal will pop up.
   - Test **Option 1 ("Assess Balance Due & Bill Customer")**:
     - Keep recommended selection, click **"Authorize Inward & Verify Weight"**.
     - Notice shipment completes inwarding, moves to `'weight_verified'`, and attaches the photo.
   - Test **Option 2 ("Operations Override / Waive Difference")**:
     - Select Option 2 without entering notes — observe validation warning: *"Please provide an operational justification note"*.
     - Click quick tag `+ Hub added protective packaging` and submit.
     - Notice the audit note is recorded and shipment advances to `'weight_verified'`.

---

### Conclusion & Sign-Off Checklist

- [x] **Gherkin Acceptance Criteria Met**: Arriving AWB bag scanned $\to$ weight submitted via inward desk $\to$ shipment moves to `'weight_verified'` $\to$ package photo attached to record.
- [x] **>10% Scale Divergence Guard**: Automatic warning and balance due recalculation.
- [x] **Operational & Customer Billing Protocol**: Choice between charging customer with notification or ops override with justification.
- [x] **All automated unit and regression tests passing (20/20)**.
- [x] **Clean Next.js Turbopack build (59/59 pages static/SSG generated without errors)**.
