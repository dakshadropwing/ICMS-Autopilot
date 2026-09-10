/**
 * Centralized Validation Utilities for Super Admin Portal
 */

export const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}[Zz][0-9A-Z]{1}$/i;
export const GENERAL_TAX_ID_RE = /^[A-Za-z0-9\-_/]{4,24}$/;
export const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;
export const HOSTNAME_RE = /^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})+$/;
export const URL_RE = /^https?:\/\/[a-zA-Z0-9\-._~:/?#[\]@!$&'()*+,;=]+$/i;

/**
 * Validates an email address.
 */
export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  return EMAIL_RE.test(email.trim());
}

/**
 * Validates a phone number.
 * Allows optional leading +, parentheses, spaces, dashes.
 * Must contain between 7 and 15 digits and no letters or invalid symbols.
 */
export function isValidPhone(phone: string): boolean {
  if (!phone || typeof phone !== 'string') return false;
  const trimmed = phone.trim();
  if (!trimmed) return false;
  // Must only contain valid phone characters
  if (!/^[\d\s\-()+.]+$/.test(trimmed)) return false;
  const digitsOnly = trimmed.replace(/\D/g, '');
  return digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

/**
 * Validates GSTIN / Tax ID.
 * Supports standard 15-character Indian GSTIN as well as general international Tax IDs.
 */
export function isValidGSTIN(taxId: string, isIndia: boolean = true): boolean {
  if (!taxId || typeof taxId !== 'string') return false;
  const trimmed = taxId.trim().toUpperCase();
  if (!trimmed) return false;
  if (isIndia) {
    return GSTIN_RE.test(trimmed);
  }
  return GENERAL_TAX_ID_RE.test(trimmed);
}

/**
 * Validates a tenant slug or URL code identifier.
 */
export function isValidSlug(slug: string): boolean {
  if (!slug || typeof slug !== 'string') return false;
  const trimmed = slug.trim();
  if (trimmed.length < 2 || trimmed.length > 63) return false;
  return SLUG_RE.test(trimmed);
}

/**
 * Validates city name.
 */
export function isValidCity(city: string): boolean {
  if (!city || typeof city !== 'string') return false;
  const trimmed = city.trim();
  if (trimmed.length < 2 || trimmed.length > 60) return false;
  return /^[a-zA-Z\s\-.,']{2,60}$/.test(trimmed);
}

/**
 * Validates password strength (min 8 chars, at least 1 letter, at least 1 number or special char).
 */
export function validatePasswordStrength(password: string): { valid: boolean; message?: string } {
  if (!password) {
    return { valid: false, message: 'Password is required' };
  }
  if (password.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters long' };
  }
  if (!/[a-zA-Z]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one letter' };
  }
  if (!/[0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one number or special character' };
  }
  return { valid: true };
}

/**
 * Validates a Hex Color string.
 */
export function isValidHexColor(color: string): boolean {
  if (!color || typeof color !== 'string') return false;
  return HEX_COLOR_RE.test(color.trim());
}

/**
 * Validates a domain name.
 */
export function isValidDomain(domain: string): boolean {
  if (!domain || typeof domain !== 'string') return false;
  return HOSTNAME_RE.test(domain.trim().toLowerCase());
}

/**
 * Validates a URL.
 */
export function isValidUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return URL_RE.test(url.trim());
}
