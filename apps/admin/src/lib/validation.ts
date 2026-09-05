/**
 * Shared Admin Portal Form Validation Utilities
 */

export function validateEmail(email: string, required = false): { valid: boolean; message?: string } {
  const trimmed = (email || '').trim();
  if (!trimmed) {
    if (required) return { valid: false, message: 'Email address is required.' };
    return { valid: true };
  }
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
    return { valid: false, message: 'Please enter a valid email address (e.g. client@company.com).' };
  }
  return { valid: true };
}

export function validatePhone(phone: string, required = true): { valid: boolean; message?: string } {
  const clean = (phone || '').trim();
  if (!clean) {
    if (required) return { valid: false, message: 'Phone / mobile number is required.' };
    return { valid: true };
  }

  // Remove common separators
  const digitsOnly = clean.replace(/[\s\-()]/g, '');

  // Check if international (+...) or Indian 10-digit
  if (digitsOnly.startsWith('+91')) {
    const raw = digitsOnly.slice(3);
    if (!/^[6-9]\d{9}$/.test(raw)) {
      return { valid: false, message: 'Enter a valid 10-digit Indian mobile number (e.g. +91 9876543210).' };
    }
    return { valid: true };
  }

  if (/^[6-9]\d{9}$/.test(digitsOnly)) {
    return { valid: true };
  }

  // General international format: 7 to 15 digits
  if (/^\+?[1-9]\d{6,14}$/.test(digitsOnly)) {
    return { valid: true };
  }

  return { valid: false, message: 'Please enter a valid phone number (e.g. +91 9840123456 or +1 4155552671).' };
}

export function validateFullName(name: string, fieldName = 'Full name', required = true): { valid: boolean; message?: string } {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    if (required) return { valid: false, message: `${fieldName} is required.` };
    return { valid: true };
  }
  if (trimmed.length < 2) {
    return { valid: false, message: `${fieldName} must have at least 2 characters.` };
  }
  if (!/^[a-zA-Z0-9\s.,&'()-]{2,100}$/.test(trimmed)) {
    return { valid: false, message: `${fieldName} contains invalid characters.` };
  }
  return { valid: true };
}

export function validateRequiredText(text: string, fieldName: string, minLength = 2): { valid: boolean; message?: string } {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    return { valid: false, message: `${fieldName} is required.` };
  }
  if (trimmed.length < minLength) {
    return { valid: false, message: `${fieldName} must be at least ${minLength} characters.` };
  }
  return { valid: true };
}

export function validatePositiveNumber(val: number | string, fieldName: string, min = 0, max?: number): { valid: boolean; message?: string } {
  const num = typeof val === 'string' ? parseFloat(val) : val;
  if (isNaN(num)) {
    return { valid: false, message: `${fieldName} must be a valid number.` };
  }
  if (num < min) {
    return { valid: false, message: `${fieldName} cannot be less than ${min}.` };
  }
  if (max !== undefined && num > max) {
    return { valid: false, message: `${fieldName} cannot exceed ${max}.` };
  }
  return { valid: true };
}

export function validatePincode(pincode: string, isIndia = true): { valid: boolean; message?: string } {
  const clean = (pincode || '').trim();
  if (!clean) {
    return { valid: false, message: 'Postal / PIN code is required.' };
  }
  if (isIndia) {
    if (!/^[1-8]\d{5}$/.test(clean)) {
      return { valid: false, message: 'Enter a valid 6-digit Indian PIN code starting with 1-8.' };
    }
  } else {
    if (!/^[a-zA-Z0-9\s-]{2,12}$/.test(clean)) {
      return { valid: false, message: 'Enter a valid postal / ZIP code (2-12 characters).' };
    }
  }
  return { valid: true };
}
