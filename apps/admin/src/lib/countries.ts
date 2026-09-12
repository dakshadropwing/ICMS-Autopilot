/**
 * Canonical Destination Countries and ISO-2 Codes for UniEx Admin Portal
 * Single source of truth ensuring consistent ISO codes, flags, and canonical country names.
 */

export interface CountryItem {
  name: string;
  code: string;
  flag: string;
  aliases: string[];
  popular?: boolean;
}

export const CANONICAL_COUNTRIES: CountryItem[] = [
  { name: 'United States', code: 'US', flag: '🇺🇸', aliases: ['usa', 'us', 'america', 'united states of america'], popular: true },
  { name: 'United Kingdom', code: 'GB', flag: '🇬🇧', aliases: ['uk', 'gb', 'great britain', 'england'], popular: true },
  { name: 'Canada', code: 'CA', flag: '🇨🇦', aliases: ['ca'], popular: true },
  { name: 'United Arab Emirates', code: 'AE', flag: '🇦🇪', aliases: ['uae', 'ae', 'dubai', 'abu dhabi'], popular: true },
  { name: 'Australia', code: 'AU', flag: '🇦🇺', aliases: ['au'], popular: true },
  { name: 'Germany', code: 'DE', flag: '🇩🇪', aliases: ['de', 'deutschland'], popular: true },
  { name: 'Singapore', code: 'SG', flag: '🇸🇬', aliases: ['sg'], popular: true },
  { name: 'Saudi Arabia', code: 'SA', flag: '🇸🇦', aliases: ['sa', 'ksa'], popular: true },
  { name: 'France', code: 'FR', flag: '🇫🇷', aliases: ['fr'], popular: true },
  { name: 'New Zealand', code: 'NZ', flag: '🇳🇿', aliases: ['nz'], popular: true },
  { name: 'Malaysia', code: 'MY', flag: '🇲🇾', aliases: ['my'], popular: true },
  { name: 'Qatar', code: 'QA', flag: '🇶🇦', aliases: ['qa'], popular: true },
  { name: 'Netherlands', code: 'NL', flag: '🇳🇱', aliases: ['nl', 'holland'], popular: false },
  { name: 'Italy', code: 'IT', flag: '🇮🇹', aliases: ['it', 'italia'], popular: false },
  { name: 'Spain', code: 'ES', flag: '🇪🇸', aliases: ['es', 'espana'], popular: false },
  { name: 'Japan', code: 'JP', flag: '🇯🇵', aliases: ['jp', 'nippon'], popular: false },
  { name: 'Kuwait', code: 'KW', flag: '🇰🇼', aliases: ['kw'], popular: false },
  { name: 'Oman', code: 'OM', flag: '🇴🇲', aliases: ['om'], popular: false },
  { name: 'Bahrain', code: 'BH', flag: '🇧🇭', aliases: ['bh'], popular: false },
  { name: 'Ireland', code: 'IE', flag: '🇮🇪', aliases: ['ie', 'eire'], popular: false },
  { name: 'Sweden', code: 'SE', flag: '🇸🇪', aliases: ['se'], popular: false },
  { name: 'Denmark', code: 'DK', flag: '🇩🇰', aliases: ['dk'], popular: false },
  { name: 'Norway', code: 'NO', flag: '🇳🇴', aliases: ['no'], popular: false },
  { name: 'Finland', code: 'FI', flag: '🇫🇮', aliases: ['fi'], popular: false },
  { name: 'Belgium', code: 'BE', flag: '🇧🇪', aliases: ['be'], popular: false },
  { name: 'Austria', code: 'AT', flag: '🇦🇹', aliases: ['at'], popular: false },
  { name: 'Poland', code: 'PL', flag: '🇵🇱', aliases: ['pl'], popular: false },
  { name: 'Portugal', code: 'PT', flag: '🇵🇹', aliases: ['pt'], popular: false },
  { name: 'Switzerland', code: 'CH', flag: '🇨🇭', aliases: ['ch', 'helvetia'], popular: false },
  { name: 'South Africa', code: 'ZA', flag: '🇿🇦', aliases: ['za', 'rsa'], popular: false },
  { name: 'Kenya', code: 'KE', flag: '🇰🇪', aliases: ['ke'], popular: false },
  { name: 'Nigeria', code: 'NG', flag: '🇳🇬', aliases: ['ng'], popular: false },
  { name: 'Philippines', code: 'PH', flag: '🇵🇭', aliases: ['ph'], popular: false },
  { name: 'Thailand', code: 'TH', flag: '🇹🇭', aliases: ['th'], popular: false },
  { name: 'Indonesia', code: 'ID', flag: '🇮🇩', aliases: ['id'], popular: false },
  { name: 'Vietnam', code: 'VN', flag: '🇻🇳', aliases: ['vn'], popular: false },
  { name: 'Hong Kong', code: 'HK', flag: '🇭🇰', aliases: ['hk'], popular: false },
  { name: 'South Korea', code: 'KR', flag: '🇰🇷', aliases: ['kr', 'korea'], popular: false },
  { name: 'China', code: 'CN', flag: '🇨🇳', aliases: ['cn'], popular: false },
  { name: 'Sri Lanka', code: 'LK', flag: '🇱🇰', aliases: ['lk'], popular: false },
  { name: 'Bangladesh', code: 'BD', flag: '🇧🇩', aliases: ['bd'], popular: false },
  { name: 'Nepal', code: 'NP', flag: '🇳🇵', aliases: ['np'], popular: false },
  { name: 'Maldives', code: 'MV', flag: '🇲🇻', aliases: ['mv'], popular: false },
  { name: 'Brazil', code: 'BR', flag: '🇧🇷', aliases: ['br', 'brasil'], popular: false },
  { name: 'Mexico', code: 'MX', flag: '🇲🇽', aliases: ['mx'], popular: false },
  { name: 'Egypt', code: 'EG', flag: '🇪🇬', aliases: ['eg'], popular: false },
  { name: 'Turkey', code: 'TR', flag: '🇹🇷', aliases: ['tr', 'turkiye'], popular: false },
  { name: 'Greece', code: 'GR', flag: '🇬🇷', aliases: ['gr'], popular: false },
  { name: 'Israel', code: 'IL', flag: '🇮🇱', aliases: ['il'], popular: false },
  { name: 'India', code: 'IN', flag: '🇮🇳', aliases: ['in', 'ind', 'bharat'], popular: true },
].sort((a, b) => a.name.localeCompare(b.name));

/**
 * Normalizes any user-entered country string into canonical CountryItem.
 */
export function resolveCanonicalCountry(query?: string): CountryItem | null {
  if (!query) return null;
  const clean = query.trim().toLowerCase();
  // Exact name or code match
  const exact = CANONICAL_COUNTRIES.find(
    c => c.name.toLowerCase() === clean || c.code.toLowerCase() === clean
  );
  if (exact) return exact;

  // Alias match
  const alias = CANONICAL_COUNTRIES.find(c => c.aliases.includes(clean));
  if (alias) return alias;

  // Substring match
  const partial = CANONICAL_COUNTRIES.find(
    c => c.name.toLowerCase().includes(clean) || clean.includes(c.name.toLowerCase())
  );
  return partial || null;
}

export function getCountryFlag(countryName?: string): string {
  const item = resolveCanonicalCountry(countryName);
  return item ? item.flag : '🌐';
}

export function getCountryIsoCode(countryName?: string): string {
  const item = resolveCanonicalCountry(countryName);
  return item ? item.code : '';
}

export function validatePostalCode(country?: string, postalCode?: string): { valid: boolean; hint?: string; example?: string; message?: string } {
  if (!postalCode) return { valid: true };
  const cleanCode = postalCode.trim();
  const c = country?.toLowerCase() || '';

  if (c.includes('united states') || c === 'usa' || c === 'us') {
    const valid = /^\d{5}(-\d{4})?$/.test(cleanCode);
    return { valid, hint: 'US zip must be 5 digits (or 5+4 format)', example: '90210' };
  }
  if (c.includes('canada') || c === 'ca') {
    const valid = /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/.test(cleanCode);
    return { valid, hint: 'Canada postal code must be A1A 1A1 format', example: 'M5V 2T6' };
  }
  if (c.includes('united kingdom') || c === 'uk' || c === 'gb') {
    const valid = /^[A-Za-z]{1,2}\d[A-Za-z\d]? ?\d[A-Za-z]{2}$/.test(cleanCode);
    return { valid, hint: 'UK outward + inward format', example: 'SW1A 1AA' };
  }
  if (c.includes('australia') || c === 'au') {
    const valid = /^\d{4}$/.test(cleanCode);
    return { valid, hint: 'Australia postcode must be 4 digits', example: '2000' };
  }
  if (c.includes('germany') || c === 'de') {
    const valid = /^\d{5}$/.test(cleanCode);
    return { valid, hint: 'German PLZ must be 5 digits', example: '10115' };
  }
  if (c.includes('india') || c === 'in') {
    const valid = /^[1-9]\d{5}$/.test(cleanCode);
    return { valid, hint: 'Indian PIN must be 6 digits', example: '500081' };
  }
  return { valid: cleanCode.length >= 2, hint: 'Must be at least 2 alphanumeric characters' };
}
