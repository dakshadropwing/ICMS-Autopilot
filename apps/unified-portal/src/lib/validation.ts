/**
 * Shared input validation for the public site forms.
 *
 * Every validator returns `null` when the value is acceptable, or a short,
 * human-readable message when it is not. Messages are written to be shown
 * directly under the field, so they say what to do rather than what went
 * wrong ("Enter a weight of at least 0.1 kg", not "Invalid weight").
 *
 * Keeping these pure and framework-free means the same rules can be reused
 * by the booking flow and by tests without dragging React in.
 */

// ── Limits ───────────────────────────────────────────────────────────────
// Chosen to match what the carriers actually accept: air freight tops out
// well before 300 kg on a single piece, and no courier accepts a side over
// 300 cm. Rejecting here saves a pointless round-trip to /api/pricing.
export const WEIGHT_MIN_KG = 0.1;
export const WEIGHT_MAX_KG = 300;
export const DIMENSION_MIN_CM = 1;
export const DIMENSION_MAX_CM = 300;
export const AWB_MIN_LEN = 4;
export const AWB_MAX_LEN = 40;

/** AWB / tracking numbers across DHL, FedEx, UPS and Aramex are alphanumeric,
 *  sometimes with dashes. Anything else is a typo or a paste of a whole URL. */
const AWB_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\-_/]*$/;

export type ValidationResult = string | null;

// ── Tracking / AWB ───────────────────────────────────────────────────────
export function validateTrackingNumber(raw: string): ValidationResult {
  const v = raw.trim();
  if (!v) return 'Enter a tracking or AWB number.';
  if (v.length < AWB_MIN_LEN) return `Tracking numbers are at least ${AWB_MIN_LEN} characters.`;
  if (v.length > AWB_MAX_LEN) return `That looks too long — tracking numbers are under ${AWB_MAX_LEN} characters.`;
  if (!AWB_PATTERN.test(v)) return 'Use only letters, numbers and dashes — no spaces or symbols.';
  return null;
}

// ── Destination country ──────────────────────────────────────────────────
// UniEx ships internationally only (pickup is always India) — this holds
// regardless of source, since the country list itself can come from CMS
// content (see HomeClient.tsx's `dynamicCountries`) that isn't guaranteed
// to exclude India the way the hardcoded fallback lists do.
const DOMESTIC_DESTINATION_ALIASES = new Set(['india', 'in', 'bharat', 'hindustan', 'republic of india']);

export function isDomesticDestination(value: string): boolean {
  return DOMESTIC_DESTINATION_ALIASES.has(value.trim().toLowerCase());
}

export function validateCountry(value: string, allowed?: readonly string[]): ValidationResult {
  const v = value.trim();
  if (!v) return 'Select a destination country.';
  if (isDomesticDestination(v)) return 'UniEx ships internationally only — please choose a destination outside India.';
  // `allowed` is optional so CMS-driven country lists can skip the check.
  if (allowed && allowed.length > 0 && !allowed.includes(v)) {
    return 'Select a destination country from the list.';
  }
  return null;
}

// ── Weight ───────────────────────────────────────────────────────────────
export function validateWeight(value: number | string): ValidationResult {
  const n = typeof value === 'number' ? value : parseFloat(String(value).trim());
  if (String(value).trim() === '') return 'Enter the parcel weight.';
  if (!Number.isFinite(n)) return 'Enter the weight as a number, e.g. 2.5';
  if (n <= 0) return 'Weight must be greater than zero.';
  if (n < WEIGHT_MIN_KG) return `Minimum billable weight is ${WEIGHT_MIN_KG} kg.`;
  if (n > WEIGHT_MAX_KG) return `For parcels over ${WEIGHT_MAX_KG} kg, contact us for a freight quote.`;
  // Couriers bill to 0.1 kg; more precision is noise and confuses the quote.
  if (Math.round(n * 10) / 10 !== n) return 'Round the weight to one decimal place, e.g. 2.5';
  return null;
}

// ── A single dimension ───────────────────────────────────────────────────
export function validateDimension(value: string, label: string): ValidationResult {
  const v = value.trim();
  if (!v) return null; // optional on its own — the cross-field rule handles the rest
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return `${label} must be a number.`;
  if (n <= 0) return `${label} must be greater than zero.`;
  if (n < DIMENSION_MIN_CM) return `${label} must be at least ${DIMENSION_MIN_CM} cm.`;
  if (n > DIMENSION_MAX_CM) return `${label} cannot exceed ${DIMENSION_MAX_CM} cm.`;
  return null;
}

/**
 * Volumetric weight needs all three sides, so a partially filled set is
 * always a mistake — either the customer finishes it or clears it. Returning
 * one message for the whole group avoids lighting up three fields at once.
 */
export function validateDimensionSet(
  length: string,
  width: string,
  height: string,
): ValidationResult {
  const entered = [length, width, height].map(d => d.trim()).filter(Boolean);
  if (entered.length === 0) return null; // all blank — dimensions are optional
  if (entered.length < 3) {
    return 'Enter all three dimensions (L, W and H) — or leave them all blank.';
  }
  return null;
}

// ── Whole rate-calculator form ───────────────────────────────────────────
export interface RateFormValues {
  country: string;
  weight: number | string;
  length: string;
  width: string;
  height: string;
}

export interface RateFormErrors {
  country?: string;
  weight?: string;
  length?: string;
  width?: string;
  height?: string;
  dimensions?: string;
}

export function validateRateForm(
  values: RateFormValues,
  allowedCountries?: readonly string[],
): RateFormErrors {
  const errors: RateFormErrors = {};

  const country = validateCountry(values.country, allowedCountries);
  if (country) errors.country = country;

  const weight = validateWeight(values.weight);
  if (weight) errors.weight = weight;

  const length = validateDimension(values.length, 'Length');
  if (length) errors.length = length;
  const width = validateDimension(values.width, 'Width');
  if (width) errors.width = width;
  const height = validateDimension(values.height, 'Height');
  if (height) errors.height = height;

  // Only complain about an incomplete set once each individual side is sane,
  // otherwise the customer sees two contradictory messages for one mistake.
  if (!length && !width && !height) {
    const set = validateDimensionSet(values.length, values.width, values.height);
    if (set) errors.dimensions = set;
  }

  return errors;
}

export function hasErrors(errors: object): boolean {
  return Object.values(errors).some(Boolean);
}
