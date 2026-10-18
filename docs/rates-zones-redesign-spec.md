# Rates & Zones Master — Redesign Reference

**Component:** `RatesAndZonesPanel.tsx`
**Live prototype:** https://claude.ai/artifact/GnXmZGoPJaj2upoLPEBWWH
**Principle:** Same table shape the team already knows. Nothing moves to a new column — the existing `Weight Range` and `Rate` cells become *basis-aware*, and everything that doesn't fit a compact cell lives in an expandable row directly under the slab.

---

## 1. Columns (unchanged, strict order)

| # | Column | Source | Notes |
|---|--------|--------|-------|
| 1 | Zone | `partner_zones.zone` | mint chip — **now click-to-edit with validation**, see §8 |
| 2 | Country / Postcode | `partner_zones.match_value` (+ `country` when scoped) | **now a validated two-field editor**, see §8 |
| 3 | Weight Range | derived from `partner_rate_slabs` | **now basis-aware**, see §2 |
| 4 | Basis | `partner_rate_slabs.rate_basis` | **now click-to-edit chip**, see §3 |
| 5 | Category | `partner_rate_slabs.category` (`DOC` / `PARCEL`) | unchanged |
| 6 | Rate | derived from `partner_rate_slabs` | **now basis-aware**, see §2 |
| 7 | Actions | — | unchanged (edit / delete icons) |

A row with no `partner_rate_slabs` entry (pure zone→country mapping, `rate_basis = COUNTRY` in the UI model) renders `—` in Weight Range, Basis, Category and Rate exactly as today, and gets **no expand chevron** — there's nothing to expand.

---

## 2. Basis-aware Weight Range & Rate cells

Rather than adding a column per `rate_basis` field, each cell picks a format function keyed by `rate_basis`. Anything beyond these two values lives in the expand drawer (§4), never in a new column.

| `rate_basis` | Weight Range cell | Rate cell |
|---|---|---|
| `FLAT` | `≤ {upto_weight_kg}kg` | `₹{rate} · min ₹{min_charge}` |
| `PER_KG` | `{from_weight_kg}–{upto_weight_kg}kg` | `₹{rate}/kg · min ₹{min_charge}` |
| `INCREMENTAL_PER_KG` | `{base_weight_kg}kg +` | `₹{base_rate} + ₹{rate}/{increment_step_kg}kg` |

If any field required for that basis is still blank (e.g. right after switching basis), both cells show a neutral placeholder (`—` / `configure below`) instead of `₹NaN` or a half-filled string, and the row is auto-expanded so the admin can complete it immediately (§3).

Clicking either cell (when a slab exists) toggles the same expand drawer as the chevron — there's exactly one place these numbers are ever edited, so admins don't hunt between an inline field and a drawer field for the same value.

---

## 3. Basis column — click-to-edit + auto-provision

- **At rest:** a small colored chip (`FLAT` blue, `PER_KG` amber, `INCREMENTAL_PER_KG` violet, `COUNTRY` neutral grey) — read-only, matching the visual weight of the Category chip.
- **On click:** the chip swaps in-place for a native `<select>` (no modal, no new row) with the same 4 options. Selecting a value commits immediately.
- **On change:**
  1. Fields common to both the old and new basis (`rate`, `min_charge`, `effective_from`, `effective_to`, and `upto_weight_kg` where applicable) are carried over so re-entering known numbers isn't required.
  2. Fields unique to the new basis (`base_rate`, `base_weight_kg`, `increment_step_kg`, `from_weight_kg`, `min_weight_kg`) are created **blank**, never guessed.
  3. The row's expand drawer **opens automatically** — the admin lands directly on the fields that now need attention, with a toast: *"Basis changed to {X} — carried over what still applies"* (or *"— fill in the slab details below"* when coming from `COUNTRY`, i.e. no prior slab existed).
  4. Switching to `COUNTRY` clears the slab entirely (with a confirm step in production — the prototype does it immediately for demo speed) and collapses the drawer.

---

## 4. Expand drawer — per-basis field set

Triggered by: chevron left of the Zone chip, or clicking Weight Range / Rate, or automatically after a basis change.

| `rate_basis` | Fields shown, in order |
|---|---|
| `FLAT` | Up to weight (kg) · Rate (INR) · Min charge (INR) · Effective from · Effective to |
| `PER_KG` | From weight (kg) · Up to weight (kg) · Min weight (kg) · Rate/kg (INR) · Min charge (INR) · Effective from · Effective to |
| `INCREMENTAL_PER_KG` | Base rate (INR) · Base weight (kg) · Step size (kg) · Rate/step (INR) · Min charge (INR) · Effective from · Effective to |

Each field is a click-to-edit value (click → input appears in place → `Enter`/blur saves, `Esc` cancels), laid out in a compact auto-wrapping grid, indented under the Zone column so it visually belongs to its row.

---

## 5. Inline edit — interaction contract (applies to every editable cell)

- **Default state:** plain text/chip, subtle hover background signals it's clickable.
- **Activate:** click → renders a bordered `<input>` (or `<select>` for Basis) matching the cell's font, auto-focused and pre-filled/selected.
- **Commit:** `Enter` or blur → saves and re-renders the static state; a small toast confirms (*"Field updated"*).
- **Cancel:** `Esc` → discards and reverts, no toast.
- No page-level "Save" button and no row-level edit mode — every field commits independently.
- **Exception:** `Country / Postcode` is a two-field form (§8) with explicit Save/Cancel buttons rather than blur-commit, since blur fires when tabbing between its two inputs and would half-save.

---

## 6. Empty state (per vendor)

When a vendor has zero `partner_zones` and zero `partner_rate_slabs` rows:

```
        [ layers icon ]
No rate slabs or zone mappings configured for {vendor.name} yet.
Use the "+ Add zone / rate entry" button below to add rates or map countries.

                                              [+ Add zone / rate entry]
```

Table header row stays visible (same 7 columns) above the empty state so the admin always sees what they're about to fill in.

---

## 7. Data model reference (no schema changes required)

This redesign is presentation-only — it reads/writes the existing `partner_zones` and `partner_rate_slabs` tables and the existing `GET/POST /api/delivery-partners/{code}/zones` and `/slabs` endpoints. No new columns, no new endpoints. See `PRICING_CONSOLE_AND_ENGINE_DOCUMENTATION.md` §5 for the authoritative field list per table.

---

## 8. Zone & Country/Postcode — validated in-place editors

Both fields feed directly into the 4-tier zone resolution waterfall
(doc §3), so bad input here doesn't just look wrong — it can make a
zone silently never match. Validation happens on every keystroke, not
just on save.

### 8.1 Zone (`partner_zones.zone`)

- **Required.** Blank → hard error, blocks save.
- **Pattern:** letters, numbers, spaces or hyphens only, max 10
  characters (`^[A-Za-z0-9][A-Za-z0-9 \-]{0,9}$`) — covers both numeric
  zones (`1`–`8`) and named ones (`USA-A`).
- Invalid input gets a red border + inline message immediately; `Enter`
  or blur re-attempts save (and re-validates), `Esc` reverts to the
  last saved value with no save attempt.

### 8.2 Country (`partner_zones.country` / scoped `match_value`)

- **Required.** Blank → hard error, blocks save.
- **Soft validation, not hard-blocked:** checked against the known
  country/alias list (doc §3 — `USA`/`US`/`America` → United States,
  `UK`/`Great Britain`/`England` → United Kingdom, `UAE`/`Dubai`/
  `Emirates` → United Arab Emirates, etc). An unrecognized value shows
  an amber warning — *"Not a recognized name or alias — zone
  resolution may silently miss '{value}'"* — but **does not block
  save**, since an admin may legitimately be entering a country the
  alias table doesn't have yet. This is the one open question worth
  confirming with the team: whether production should hard-block
  against the real backend country/alias list instead of warning.
- Field offers autocomplete (`<datalist>` in the prototype) against
  the known list to reduce typos without forcing a fixed set.

### 8.3 Postcode prefix / range (`partner_zones.match_value` when scoped)

- **Optional** — a bare country-level rule is valid with this field
  empty.
- If provided, must match one of:
  - **Prefix:** digits only (`90`) → valid.
  - **Range:** `{digits}-{digits}` with start strictly less than end
    (`10001-10020`) → valid.
  - Anything else (letters, malformed range, start ≥ end) → hard
    error, blocks save.

### 8.4 Interaction shape

- **Zone:** single click-to-edit input, same commit contract as §5
  (Enter/blur saves if valid, Esc cancels) — the one field-level
  exception is that an invalid value on blur keeps the editor open
  with the error shown rather than reverting, so a genuine typo isn't
  silently discarded.
- **Country / Postcode:** clicking opens a small stacked two-field
  form (Country, then Postcode/range) with its own Save/Cancel
  buttons — see §5's exception note. Save is disabled while either
  field is in an error state; a warning on Country doesn't disable
  Save.
