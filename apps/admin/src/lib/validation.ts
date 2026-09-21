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

// International calling codes map
export const COUNTRY_DIAL_CODES: Record<string, string> = {
  'United States': '+1',
  'United Kingdom': '+44',
  'Canada': '+1',
  'Australia': '+61',
  'United Arab Emirates': '+971',
  'Germany': '+49',
  'Singapore': '+65',
  'Saudi Arabia': '+966',
  'France': '+33',
  'Japan': '+81',
  'Malaysia': '+60',
  'New Zealand': '+64',
  'Netherlands': '+31',
  'Italy': '+39',
  'Qatar': '+974',
  'Kuwait': '+965',
  'Oman': '+968',
  'Bahrain': '+973',
  'Spain': '+34',
  'Switzerland': '+41',
  'South Africa': '+27',
  'Ireland': '+353',
  'Sweden': '+46',
  'Belgium': '+32',
  'Austria': '+43',
  'Denmark': '+45',
  'Norway': '+47',
  'Finland': '+358',
  'Poland': '+48',
  'Portugal': '+351',
  'Philippines': '+63',
  'Thailand': '+66',
  'Indonesia': '+62',
  'Vietnam': '+84',
  'Hong Kong': '+852',
  'South Korea': '+82',
  'Sri Lanka': '+94',
  'Bangladesh': '+880',
  'Nepal': '+977',
  'Maldives': '+960',
  'Mauritius': '+230',
  'India': '+91',
};

export function getCountryDialCode(countryName?: string): string {
  if (!countryName) return '';
  const match = Object.keys(COUNTRY_DIAL_CODES).find(
    k => k.toLowerCase() === countryName.trim().toLowerCase()
  );
  return match ? COUNTRY_DIAL_CODES[match] : '';
}

export function getPhonePlaceholder(countryName?: string): string {
  const c = (countryName || '').trim().toLowerCase();
  if (c === 'united states' || c === 'canada' || c === 'us' || c === 'ca') {
    return '415 555 2671';
  }
  if (c === 'united kingdom' || c === 'uk' || c === 'gb') {
    return '7911 123456';
  }
  if (c === 'australia' || c === 'au') {
    return '412 345 678';
  }
  if (c === 'india' || c === 'in') {
    return '98401 23456';
  }
  if (c === 'united arab emirates' || c === 'uae') {
    return '50 123 4567';
  }
  return 'Mobile / phone number';
}

export function validatePhone(phone: string, required = true, country?: string): { valid: boolean; message?: string } {
  const clean = (phone || '').trim();
  if (!clean) {
    if (required) return { valid: false, message: 'Phone / mobile number is required.' };
    return { valid: true };
  }

  const c = (country || '').trim().toLowerCase();
  const digitsOnly = clean.replace(/[\s\-()]/g, '');

  // If specific international country provided (not India)
  if (c && c !== 'india' && c !== 'in') {
    const dialCode = getCountryDialCode(country);
    let localPart = digitsOnly;
    if (dialCode && localPart.startsWith(dialCode)) {
      localPart = localPart.slice(dialCode.length);
    } else if (localPart.startsWith('+')) {
      localPart = localPart.replace(/^\+\d{1,4}/, '');
    }

    if (localPart.length < 5) {
      return {
        valid: false,
        message: dialCode
          ? `Enter recipient's phone number for ${country} (${dialCode}).`
          : 'Please enter a valid international phone number (min 5 digits).'
      };
    }
    if (!/^\+?[\d]{6,15}$/.test(digitsOnly)) {
      return { valid: false, message: `Please enter a valid phone number for ${country}.` };
    }
    return { valid: true };
  }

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

/**
 * Validates country-specific postal / PIN / ZIP code.
 */
export function validatePostalCode(postalCode: string, country?: string): { valid: boolean; message?: string } {
  const clean = (postalCode || '').trim();
  if (!clean) {
    return { valid: false, message: 'Postal / ZIP code is required.' };
  }

  const c = (country || '').trim().toLowerCase();

  // 1. United States (US, USA, United States of America)
  if (c === 'united states' || c === 'us' || c === 'usa' || c === 'united states of america') {
    // US ZIP codes are either 5 digits (e.g. 90210, 10001) or 9 digits ZIP+4 (e.g. 12345-6789)
    if (!/^\d{5}(-\d{4})?$/.test(clean)) {
      return { 
        valid: false, 
        message: 'Enter a valid 5-digit US ZIP Code (e.g. 90210 or 10001-1234).' 
      };
    }
    if (clean === '00000' || clean.startsWith('00000')) {
      return {
        valid: false,
        message: 'Invalid US ZIP Code (00000 is not a valid US delivery zone).'
      };
    }
    return { valid: true };
  }

  // 2. India (IN)
  if (c === 'india' || c === 'in' || c === 'ind') {
    if (!/^[1-8]\d{5}$/.test(clean)) {
      return { 
        valid: false, 
        message: 'Enter a valid 6-digit Indian PIN code starting with 1-8.' 
      };
    }
    return { valid: true };
  }

  // 3. United Kingdom (UK, Great Britain, England)
  if (c === 'united kingdom' || c === 'uk' || c === 'great britain' || c === 'gb' || c === 'england') {
    const ukRegex = /^[A-Z]{1,2}[0-9][A-Z0-9]?\s*[0-9][A-Z]{2}$/i;
    if (!ukRegex.test(clean)) {
      return { 
        valid: false, 
        message: 'Enter a valid UK Postcode (e.g. SW1A 1AA or EC1A 1BB).' 
      };
    }
    return { valid: true };
  }

  // 4. Canada (CA)
  if (c === 'canada' || c === 'ca') {
    const caRegex = /^[A-CEGHJ-NPR-TVXY]\d[A-CEGHJ-NPR-TV-Z]\s*\d[A-CEGHJ-NPR-TV-Z]\d$/i;
    if (!caRegex.test(clean)) {
      return { 
        valid: false, 
        message: 'Enter a valid Canadian Postal Code (e.g. M5V 2T6 or K1A 0B1).' 
      };
    }
    return { valid: true };
  }

  // 5. Australia (AU)
  if (c === 'australia' || c === 'au') {
    if (!/^\d{4}$/.test(clean)) {
      return { 
        valid: false, 
        message: 'Enter a valid 4-digit Australian Postcode (e.g. 2000 or 3000).' 
      };
    }
    return { valid: true };
  }

  // 6. European 5-digit countries: Germany (DE), France (FR), Italy (IT), Spain (ES)
  if (['germany', 'france', 'italy', 'spain', 'de', 'fr', 'it', 'es'].includes(c)) {
    if (!/^\d{5}$/.test(clean)) {
      return { 
        valid: false, 
        message: `Enter a valid 5-digit postal code for ${country}.` 
      };
    }
    return { valid: true };
  }

  // 7. Singapore (SG)
  if (c === 'singapore' || c === 'sg') {
    if (!/^\d{6}$/.test(clean)) {
      return { 
        valid: false, 
        message: 'Enter a valid 6-digit Singapore Postal Code (e.g. 018956).' 
      };
    }
    return { valid: true };
  }

  // 8. United Arab Emirates (UAE) / Dubai / Saudi Arabia
  if (c === 'united arab emirates' || c === 'uae' || c === 'dubai' || c === 'saudi arabia') {
    if (!/^[a-zA-Z0-9\s-]{2,10}$/.test(clean)) {
      return { valid: false, message: 'Enter a valid postal reference (e.g. 00000 or PO Box).' };
    }
    return { valid: true };
  }

  // 9. General International standard fallback
  if (!/^[a-zA-Z0-9\s-]{2,12}$/.test(clean)) {
    return { valid: false, message: 'Enter a valid postal / ZIP code (2-12 alphanumeric characters).' };
  }

  return { valid: true };
}

export function validatePassword(password: string, required = true): { valid: boolean; message?: string } {
  const trimmed = (password || '').trim();
  if (!trimmed) {
    if (required) return { valid: false, message: 'Password is required.' };
    return { valid: true };
  }
  const errors: string[] = [];
  if (trimmed.length < 8) {
    errors.push('at least 8 characters');
  }
  if (!/[A-Z]/.test(trimmed)) {
    errors.push('at least 1 uppercase letter');
  }
  if (!/\d/.test(trimmed)) {
    errors.push('at least 1 number');
  }
  if (errors.length > 0) {
    return { valid: false, message: `Password must contain ${errors.join(' and ')}.` };
  }
  return { valid: true };
}

export function validatePincode(pincode: string, isIndia = true, country?: string): { valid: boolean; message?: string } {
  if (isIndia || country?.toLowerCase() === 'india') {
    return validatePostalCode(pincode, 'India');
  }
  return validatePostalCode(pincode, country || 'international');
}

/**
 * Validate Hub Code
 * Format: 3-letter location code followed by a hyphen and 2-digit hub sequence (e.g. CHN-01, KUM-02, DEL-01, BLR-02)
 */
export function validateHubCode(code: string, required = false): { valid: boolean; message?: string } {
  const trimmed = (code || '').trim().toUpperCase();
  if (!trimmed) {
    if (required) return { valid: false, message: 'Hub code is required (e.g. CHN-01, KUM-02).' };
    return { valid: true };
  }
  if (!/^[A-Z]{3}-\d{2}$/.test(trimmed)) {
    return {
      valid: false,
      message: 'Hub code must be a 3-letter city code followed by a hyphen and 2 digits (e.g. CHN-01, KUM-02).'
    };
  }
  return { valid: true };
}

