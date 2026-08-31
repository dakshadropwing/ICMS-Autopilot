# UNIEX ICMS — UNIVERSAL CARRIER & TRACKING AUTOMATION AUDIT
**Multi-Carrier Layer, Poller Daemon, Webhooks, and Truth Matrix**
*Audit Date: August 31, 2026 | Scope: Post-Pickup Carrier Orchestration*

---

## 1. Multi-Carrier Registry & Credential Truth Matrix

The Universal Carrier Layer provides a normalized adapter interface across all commercial international freight carriers. In compliance with client directives, credential states are strictly separated between live APIs and configuration fallbacks:

| Carrier | Service Name | Protocol / Format | Credential Status & Badge | Fallback Mode |
| :--- | :--- | :--- | :--- | :--- |
| **DHL Express** | DHL Express Worldwide | REST API / PDF Label | `🟢 REAL DATABASE / CARRIER REGISTRY` | Published DHL All-In Tariff Matrix 2026 |
| **Atlantic Courier**| Atlantic USA Ground / Express | REST / PDF & ZPL | `🟢 REAL DATABASE / CARRIER REGISTRY` | Atlantic July 2026 Rate Card (Self & Duty Paid) |
| **FedEx** | FedEx International Priority | REST API / PDF Label | `🟡 EXTERNAL CREDENTIAL REQUIRED` | Standard Tariff Matrix with Multiplier |
| **UPS** | UPS Express Saver | REST API / ZPL Label | `🟡 EXTERNAL CREDENTIAL REQUIRED` | Standard Tariff Matrix with Multiplier |
| **Aramex** | Aramex Priority Express | REST API / PDF Label | `🟡 EXTERNAL CREDENTIAL REQUIRED` | Middle East & Asia Zone Tariff Matrix |
| **UniEx Direct** | Custom Direct Linehaul | Internal Dispatch | `🟢 REAL DATABASE / REAL API` | Authoritative UniEx Direct Lane Rates |

---

## 2. Automated Tracking Poller & Webhook Pipeline

```
                                  [CARRIER AUTOMATION TIMELINE]
                                 
   (Carrier Webhook Push)  -----> [ POST /api/carriers/webhooks/{code} ]
                                                 |
                                         (HMAC SHA256 Verify)
                                                 |
   (30-Min Background Poller) --> [ POST /api/carriers/tracking/poll-active ]
                                                 |
                                         (Normalize Milestones)
                                                 |
                                      +----------+----------+
                                      |                     |
                              [Internal Ops View]   [Masked Customer View]
                              (Raw Carrier Status)  (Clean Privacy Milestones)
```

### Automation & Resilience Features:
1. **Background Poller Daemon**: Batch syncs all active, non-terminal international shipments every 30 minutes.
2. **Terminal Status Freeze**: Parcels reaching `delivered`, `return_to_origin`, or `cancelled` are marked `is_terminal = True` to eliminate redundant API calls.
3. **Out-of-Order Protection**: State machine rank ordering prevents delayed carrier webhook packets from regressing a `delivered` shipment back to `in_transit`.
4. **HMAC Webhook Ingestion**: Validates carrier signatures before appending tracking events.
5. **Customer Privacy Masking**: Public tracking events (`/track/[booking_number]`) mask internal rider names and carrier vendor identifiers while providing clear milestone tracking.
