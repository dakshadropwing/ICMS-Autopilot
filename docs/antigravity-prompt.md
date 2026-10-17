# Antigravity task prompt — Rates & Zones Master redesign

Paste everything below the line into Antigravity, with the repo open and
`rates-zones-redesign-spec.md` attached/pasted alongside it (it has the
full field-by-field behavior spec — treat it as the source of truth for
exact formats and interaction rules).

---

## Task

Redesign the "Rates & Zones Master" table inside
`apps/admin/src/app/(portal)/pricing/page.tsx` →
`RatesAndZonesPanel.tsx` so the existing `Weight Range` and `Rate`
columns render differently depending on each row's `rate_basis`
(`FLAT`, `PER_KG`, `INCREMENTAL_PER_KG`), instead of leaving most
cells blank for whichever basis doesn't apply. Do **not** add, remove,
reorder, or rename any table columns. Reference implementation
(interaction behavior only, not visual styling — match our existing
design system instead) is here:
https://claude.ai/artifact/GnXmZGoPJaj2upoLPEBWWH

### Hard constraints

- Table stays 7 columns, this exact order: `Zone`, `Country / Postcode`,
  `Weight Range`, `Basis`, `Category`, `Rate`, `Actions`.
- No new API endpoints. Continue using the existing
  `GET/POST /api/delivery-partners/{code}/zones` and
  `GET/POST /api/delivery-partners/{code}/slabs` endpoints
  (`backend/app/api/delivery_partners.py`,
  `backend/app/services/partner_rate_service.py`).
- No schema changes to `PartnerZone` / `PartnerRateSlab`
  (`backend/app/models/delivery_partner.py`,
  `backend/app/models/pricing_rule.py`).
- Rows with no associated `partner_rate_slabs` entry (pure
  zone→country mapping) keep rendering `—` across Weight Range,
  Basis, Category, Rate exactly as today — no expand affordance on
  those rows.

### What to build

1. **Basis-aware `Weight Range` and `Rate` cells.** Add a small
   formatter keyed on `rate_basis` (see the spec's §2 table for the
   exact string format per basis). When a required field for the
   current basis is empty (e.g. right after switching basis), render
   a neutral placeholder instead of `NaN`/`undefined`.

2. **Expandable detail row.** Add a chevron toggle before the Zone
   chip on any row that has a slab. Expanding renders a sub-row
   (`colSpan` across all 7 columns) with a small field grid showing
   *only* the fields that basis actually uses (spec §4 has the exact
   field list and order per basis — e.g. `INCREMENTAL_PER_KG` shows
   `base_rate`, `base_weight_kg`, `increment_step_kg`, `rate`,
   `min_charge`, `effective_from`, `effective_to`; `FLAT` shows a
   3-field subset of those). Clicking the Weight Range or Rate cell
   (when a slab exists) should also open this same drawer.

3. **Click-to-edit `Basis` chip.** Replace the current basis display
   with: static colored chip at rest → click swaps it for a `<select>`
   in place → `onChange` commits immediately. On commit:
   - carry over fields common to old/new basis (`rate`, `min_charge`,
     `effective_from`, `effective_to`, `upto_weight_kg` where
     applicable) via a small `buildSlabForBasis(newBasis, oldSlab)`
     mapper (spec §3 has the full carry-over rule),
   - leave basis-unique fields blank rather than guessing,
   - auto-open the expand drawer for that row so the new required
     fields are immediately visible,
   - surface a toast confirming the change (copy in spec §3).

4. **Inline edit on every editable cell** (`Country / Postcode` text,
   and every field inside the expand drawer): click → input appears
   in place, focused; `Enter`/blur commits with a toast, `Esc`
   cancels. No page-level Save button, no row-level "edit mode" — this
   matches the existing inline-edit behavior already on
   `Country / Postcode` today, just extended consistently to the new
   fields. Full contract is spec §5.

5. **Empty state.** When a vendor has zero zones and zero slabs, keep
   the header row visible and render the existing empty-state pattern
   (icon + "No rate slabs or zone mappings configured for {vendor}
   yet." + "+ Add zone / rate entry" button) — this already exists in
   the codebase; just make sure it still triggers correctly once the
   basis-aware rendering lands (i.e. an empty slab list shouldn't
   throw in the new formatter functions).

6. **Validated in-place editing for `Zone` and `Country / Postcode`.**
   Both feed the 4-tier zone resolution waterfall
   (`partner_rate_service.py::resolve_zone`), so bad values here can
   silently break matching — validate on every keystroke, not just on
   submit. Full rules in spec §8:
   - `Zone`: required, pattern `^[A-Za-z0-9][A-Za-z0-9 \-]{0,9}$`
     (letters/numbers/spaces/hyphens, max 10 chars). Single
     click-to-edit input; invalid state shows a red border + inline
     message and **keeps the editor open** rather than silently
     reverting on blur.
   - `Country`: required; check against the existing country/alias
     table used by `resolve_zone` (`USA`/`US`/`America` →
     `United States`, etc. — reuse that resolution logic or its data,
     don't hardcode a second copy). Unrecognized values show an amber
     **warning**, not a blocking error — this is a judgment call, flag
     it in review rather than assuming (see note below).
   - `Postcode` / range (optional): digits-only prefix, or
     `{digits}-{digits}` with start < end. Anything else is a hard
     error and blocks save.
   - Replace the current single free-text `Country / Postcode` editor
     with a small two-field form (Country, then Postcode/range) with
     explicit Save/Cancel buttons — don't use blur-to-commit here,
     since blur fires when tabbing between the two fields and would
     half-save.

### Open question — flag, don't silently decide

Whether an unrecognized `Country` value should actually **block**
save against the real backend alias list (`GET` whatever endpoint
exposes it, or a shared constant) instead of just warning. The
prototype warns-and-allows on the reasoning that an admin might be
entering a genuinely new country the alias table doesn't have yet —
confirm this with product/ops before shipping either behavior.

### Acceptance criteria

- [ ] All 3 `rate_basis` values render correct, readable Weight Range
      + Rate text with no column added.
- [ ] Switching a row's basis carries over shared fields, blanks new
      ones, and auto-expands the drawer — verified for all 3×3 basis
      transition pairs (COUNTRY→FLAT, FLAT→PER_KG, PER_KG→INCREMENTAL_PER_KG,
      etc.).
- [ ] Every drawer field is independently inline-editable and persists
      via the existing `PUT`/`POST` slab endpoints on commit.
- [ ] Rows without a slab render unchanged (`—`, no chevron).
- [ ] Empty-state per vendor unaffected.
- [ ] No new columns, no layout shift in column widths on load.
- [ ] Zone and Country/Postcode reject invalid input inline (pattern
      errors for Zone/postcode, required-field errors for both) and
      never let a malformed value reach the `zones` endpoint.
- [ ] An unrecognized country shows the warning copy without blocking
      save, pending the open question above being resolved.
