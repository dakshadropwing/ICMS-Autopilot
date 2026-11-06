import { validatePostalCode } from './pincode';

export type PostalStatus = 'empty' | 'incomplete' | 'invalid' | 'valid';

export interface PostalInputStatus {
  status: PostalStatus;
  message: string;
}

// Countries whose postal codes have a fixed minimum length, so a short but otherwise well-formed
// entry can be told apart from a wrong one while the customer is still typing.
const LENGTH_RULES: { countries: string[]; chars: RegExp; minLength: number }[] = [
  { countries: ['united states', 'us', 'usa', 'united states of america'], chars: /^[\d-]+$/, minLength: 5 },
  { countries: ['india', 'in', 'ind'], chars: /^\d+$/, minLength: 6 },
  { countries: ['singapore', 'sg'], chars: /^\d+$/, minLength: 6 },
  { countries: ['australia', 'au'], chars: /^\d+$/, minLength: 4 },
  { countries: ['united kingdom', 'uk', 'great britain', 'gb', 'england'], chars: /^[A-Z0-9\s]+$/i, minLength: 5 },
  { countries: ['germany', 'france', 'italy', 'spain', 'de', 'fr', 'it', 'es'], chars: /^\d+$/, minLength: 5 },
  { countries: ['canada', 'ca'], chars: /^[A-Z0-9\s]+$/i, minLength: 6 },
];

/** Valid / invalid / incomplete / empty status of the destination postal code, with the message to show. */
export function getPostalInputStatus(postalCode: string, country?: string): PostalInputStatus {
  const clean = (postalCode || '').trim();
  if (!clean) return { status: 'empty', message: 'Postal / ZIP code is required.' };

  const check = validatePostalCode(clean, country);
  if (check.valid) return { status: 'valid', message: 'Postal code format looks right.' };

  const key = (country || '').trim().toLowerCase();
  const rule = LENGTH_RULES.find((r) => r.countries.includes(key));
  const compact = clean.replace(/[\s-]/g, '');
  if (rule && rule.chars.test(clean) && compact.length < rule.minLength) {
    return {
      status: 'incomplete',
      message: `Keep typing: ${country} postal codes have at least ${rule.minLength} characters (${compact.length} so far).`,
    };
  }
  return { status: 'invalid', message: check.message || 'Enter a valid postal / ZIP code.' };
}

/** Decide what a postal lookup may write into the receiver's city/state.
 *  A field is filled when it is blank or still holds the value the previous lookup put there;
 *  anything the customer typed or changed is kept. */
export function mergeLookupIntoAddress(
  current: { city: string; state: string },
  lastAutoFilled: { city: string; state: string },
  lookup: { city?: string; state?: string },
): { city: string; state: string; keptCity: boolean; keptState: boolean } {
  const pick = (cur: string, auto: string, found?: string) => {
    if (!found) return { value: cur, kept: false };
    if (!cur || cur === auto) return { value: found, kept: false };
    return { value: cur, kept: cur !== found };
  };
  const city = pick(current.city, lastAutoFilled.city, lookup.city);
  const state = pick(current.state, lastAutoFilled.state, lookup.state);
  return { city: city.value, state: state.value, keptCity: city.kept, keptState: state.kept };
}
