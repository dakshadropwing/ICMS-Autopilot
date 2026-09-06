/**
 * Single source of truth for the destination-country list used across the
 * rate calculator, booking form, and the /countries directory page. Every
 * dropdown/chip-list in the portal reads from here so the ordering and the
 * "recommended" set stay consistent everywhere instead of each page keeping
 * its own hand-typed array.
 */
export interface CountryInfo {
  name: string;
  code: string;
  flag: string;
  region: 'Americas' | 'Europe' | 'Asia Pacific' | 'Middle East' | 'Africa';
  transitDays: string;
  /** Shown pinned above the alphabetical list as a quick-pick shortcut. */
  recommended: boolean;
}

// Annotated here rather than on the sorted result: a contextual type does not
// propagate through `.sort()`, so the literal's `region` would widen to
// `string` and stop matching the union.
const ALL_COUNTRIES: CountryInfo[] = [
  { name: 'Australia', code: 'AU', flag: '🇦🇺', region: 'Asia Pacific', transitDays: '6–9', recommended: true },
  { name: 'Bahrain', code: 'BH', flag: '🇧🇭', region: 'Middle East', transitDays: '3–5', recommended: false },
  { name: 'Belgium', code: 'BE', flag: '🇧🇪', region: 'Europe', transitDays: '5–7', recommended: false },
  { name: 'Brazil', code: 'BR', flag: '🇧🇷', region: 'Americas', transitDays: '8–12', recommended: false },
  { name: 'Canada', code: 'CA', flag: '🇨🇦', region: 'Americas', transitDays: '5–8', recommended: true },
  { name: 'China', code: 'CN', flag: '🇨🇳', region: 'Asia Pacific', transitDays: '5–8', recommended: false },
  { name: 'France', code: 'FR', flag: '🇫🇷', region: 'Europe', transitDays: '5–7', recommended: false },
  { name: 'Germany', code: 'DE', flag: '🇩🇪', region: 'Europe', transitDays: '5–7', recommended: true },
  { name: 'Hong Kong', code: 'HK', flag: '🇭🇰', region: 'Asia Pacific', transitDays: '3–5', recommended: false },
  { name: 'Indonesia', code: 'ID', flag: '🇮🇩', region: 'Asia Pacific', transitDays: '5–8', recommended: false },
  { name: 'Italy', code: 'IT', flag: '🇮🇹', region: 'Europe', transitDays: '5–7', recommended: false },
  { name: 'Japan', code: 'JP', flag: '🇯🇵', region: 'Asia Pacific', transitDays: '4–6', recommended: false },
  { name: 'Kenya', code: 'KE', flag: '🇰🇪', region: 'Africa', transitDays: '6–9', recommended: false },
  { name: 'Kuwait', code: 'KW', flag: '🇰🇼', region: 'Middle East', transitDays: '3–5', recommended: false },
  { name: 'Malaysia', code: 'MY', flag: '🇲🇾', region: 'Asia Pacific', transitDays: '3–5', recommended: false },
  { name: 'Netherlands', code: 'NL', flag: '🇳🇱', region: 'Europe', transitDays: '5–7', recommended: false },
  { name: 'New Zealand', code: 'NZ', flag: '🇳🇿', region: 'Asia Pacific', transitDays: '7–10', recommended: false },
  { name: 'Oman', code: 'OM', flag: '🇴🇲', region: 'Middle East', transitDays: '3–5', recommended: false },
  { name: 'Qatar', code: 'QA', flag: '🇶🇦', region: 'Middle East', transitDays: '3–5', recommended: false },
  { name: 'Saudi Arabia', code: 'SA', flag: '🇸🇦', region: 'Middle East', transitDays: '3–5', recommended: false },
  { name: 'Singapore', code: 'SG', flag: '🇸🇬', region: 'Asia Pacific', transitDays: '3–5', recommended: true },
  { name: 'South Africa', code: 'ZA', flag: '🇿🇦', region: 'Africa', transitDays: '7–10', recommended: false },
  { name: 'South Korea', code: 'KR', flag: '🇰🇷', region: 'Asia Pacific', transitDays: '4–6', recommended: false },
  { name: 'Spain', code: 'ES', flag: '🇪🇸', region: 'Europe', transitDays: '6–8', recommended: false },
  { name: 'Sweden', code: 'SE', flag: '🇸🇪', region: 'Europe', transitDays: '5–7', recommended: false },
  { name: 'Switzerland', code: 'CH', flag: '🇨🇭', region: 'Europe', transitDays: '5–7', recommended: false },
  { name: 'Thailand', code: 'TH', flag: '🇹🇭', region: 'Asia Pacific', transitDays: '4–6', recommended: false },
  { name: 'United Arab Emirates', code: 'AE', flag: '🇦🇪', region: 'Middle East', transitDays: '2–4', recommended: true },
  { name: 'United Kingdom', code: 'GB', flag: '🇬🇧', region: 'Europe', transitDays: '4–6', recommended: true },
  { name: 'United States', code: 'US', flag: '🇺🇸', region: 'Americas', transitDays: '3–5', recommended: true },
];

export const COUNTRIES: CountryInfo[] = [...ALL_COUNTRIES].sort((a, b) =>
  a.name.localeCompare(b.name),
);

export const REGIONS = ['All', 'Americas', 'Europe', 'Asia Pacific', 'Middle East', 'Africa'] as const;

/** Plain, alphabetically-sorted names — for a `<select>` or a plain list. */
export const COUNTRY_NAMES: string[] = COUNTRIES.map((c) => c.name);

/** The pinned quick-pick shortcuts, alphabetically ordered among themselves. */
export const RECOMMENDED_COUNTRIES: string[] = COUNTRIES.filter((c) => c.recommended).map((c) => c.name);
