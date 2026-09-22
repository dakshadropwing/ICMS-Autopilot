/**
 * Indian Postal Code (PIN Code) & Address Validation Utility
 * Supports live India Post API resolution with instant offline prefix fallbacks.
 */

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

export type IndianState = typeof INDIAN_STATES[number];

// Known Indian PIN Code 3-digit / 2-digit major prefixes for instant offline resolution
const PINCODE_PREFIX_MAP: Record<string, { city: string; state: string }> = {
  // Tamil Nadu & Puducherry (60-64)
  '600': { city: 'Chennai', state: 'Tamil Nadu' },
  '601': { city: 'Tiruvallur', state: 'Tamil Nadu' },
  '602': { city: 'Kanchipuram', state: 'Tamil Nadu' },
  '603': { city: 'Chengalpattu', state: 'Tamil Nadu' },
  '604': { city: 'Villupuram', state: 'Tamil Nadu' },
  '605': { city: 'Puducherry', state: 'Puducherry' },
  '606': { city: 'Cuddalore', state: 'Tamil Nadu' },
  '607': { city: 'Cuddalore', state: 'Tamil Nadu' },
  '608': { city: 'Chidambaram', state: 'Tamil Nadu' },
  '609': { city: 'Mayiladuthurai', state: 'Tamil Nadu' },
  '610': { city: 'Tiruvarur', state: 'Tamil Nadu' },
  '611': { city: 'Nagapattinam', state: 'Tamil Nadu' },
  '612': { city: 'Kumbakonam', state: 'Tamil Nadu' },
  '613': { city: 'Thanjavur', state: 'Tamil Nadu' },
  '620': { city: 'Tiruchirappalli', state: 'Tamil Nadu' },
  '621': { city: 'Perambalur', state: 'Tamil Nadu' },
  '622': { city: 'Pudukkottai', state: 'Tamil Nadu' },
  '623': { city: 'Ramanathapuram', state: 'Tamil Nadu' },
  '624': { city: 'Dindigul', state: 'Tamil Nadu' },
  '625': { city: 'Madurai', state: 'Tamil Nadu' },
  '626': { city: 'Virudhunagar', state: 'Tamil Nadu' },
  '627': { city: 'Tirunelveli', state: 'Tamil Nadu' },
  '628': { city: 'Thoothukudi', state: 'Tamil Nadu' },
  '629': { city: 'Kanyakumari', state: 'Tamil Nadu' },
  '630': { city: 'Sivaganga', state: 'Tamil Nadu' },
  '631': { city: 'Arakkonam', state: 'Tamil Nadu' },
  '632': { city: 'Vellore', state: 'Tamil Nadu' },
  '635': { city: 'Krishnagiri', state: 'Tamil Nadu' },
  '636': { city: 'Salem', state: 'Tamil Nadu' },
  '637': { city: 'Namakkal', state: 'Tamil Nadu' },
  '638': { city: 'Erode', state: 'Tamil Nadu' },
  '639': { city: 'Karur', state: 'Tamil Nadu' },
  '641': { city: 'Coimbatore', state: 'Tamil Nadu' },
  '642': { city: 'Pollachi', state: 'Tamil Nadu' },
  '643': { city: 'Nilgiris', state: 'Tamil Nadu' },

  // Karnataka (56-59)
  '560': { city: 'Bengaluru', state: 'Karnataka' },
  '561': { city: 'Bengaluru Rural', state: 'Karnataka' },
  '562': { city: 'Ramanagara', state: 'Karnataka' },
  '563': { city: 'Kolar', state: 'Karnataka' },
  '570': { city: 'Mysuru', state: 'Karnataka' },
  '571': { city: 'Mandya', state: 'Karnataka' },
  '572': { city: 'Tumakuru', state: 'Karnataka' },
  '575': { city: 'Mangaluru', state: 'Karnataka' },
  '576': { city: 'Udupi', state: 'Karnataka' },
  '577': { city: 'Davanagere', state: 'Karnataka' },
  '580': { city: 'Hubballi-Dharwad', state: 'Karnataka' },
  '581': { city: 'Uttara Kannada', state: 'Karnataka' },
  '583': { city: 'Ballari', state: 'Karnataka' },
  '584': { city: 'Raichur', state: 'Karnataka' },
  '585': { city: 'Kalaburagi', state: 'Karnataka' },
  '590': { city: 'Belagavi', state: 'Karnataka' },

  // Maharashtra & Goa (40-44)
  '400': { city: 'Mumbai', state: 'Maharashtra' },
  '401': { city: 'Thane / Palghar', state: 'Maharashtra' },
  '402': { city: 'Raigad', state: 'Maharashtra' },
  '403': { city: 'Panaji', state: 'Goa' },
  '410': { city: 'Navi Mumbai / Pune', state: 'Maharashtra' },
  '411': { city: 'Pune', state: 'Maharashtra' },
  '412': { city: 'Pune Rural', state: 'Maharashtra' },
  '413': { city: 'Solapur', state: 'Maharashtra' },
  '414': { city: 'Ahmednagar', state: 'Maharashtra' },
  '415': { city: 'Satara / Ratnagiri', state: 'Maharashtra' },
  '416': { city: 'Kolhapur / Sangli', state: 'Maharashtra' },
  '421': { city: 'Kalyan / Dombivli', state: 'Maharashtra' },
  '422': { city: 'Nashik', state: 'Maharashtra' },
  '423': { city: 'Malegaon', state: 'Maharashtra' },
  '424': { city: 'Dhule', state: 'Maharashtra' },
  '425': { city: 'Jalgaon', state: 'Maharashtra' },
  '431': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
  '440': { city: 'Nagpur', state: 'Maharashtra' },
  '444': { city: 'Amravati / Akola', state: 'Maharashtra' },

  // Delhi & NCR (11)
  '110': { city: 'New Delhi', state: 'Delhi' },
  '201': { city: 'Noida / Ghaziabad', state: 'Uttar Pradesh' },
  '122': { city: 'Gurugram', state: 'Haryana' },
  '121': { city: 'Faridabad', state: 'Haryana' },

  // Telangana & Andhra Pradesh (50-53)
  '500': { city: 'Hyderabad', state: 'Telangana' },
  '501': { city: 'Ranga Reddy', state: 'Telangana' },
  '502': { city: 'Medak / Sangareddy', state: 'Telangana' },
  '505': { city: 'Karimnagar', state: 'Telangana' },
  '506': { city: 'Warangal', state: 'Telangana' },
  '520': { city: 'Vijayawada', state: 'Andhra Pradesh' },
  '522': { city: 'Guntur', state: 'Andhra Pradesh' },
  '530': { city: 'Visakhapatnam', state: 'Andhra Pradesh' },
  '533': { city: 'Kakinada', state: 'Andhra Pradesh' },
  '517': { city: 'Tirupati', state: 'Andhra Pradesh' },

  // Gujarat (36-39)
  '380': { city: 'Ahmedabad', state: 'Gujarat' },
  '382': { city: 'Gandhinagar', state: 'Gujarat' },
  '390': { city: 'Vadodara', state: 'Gujarat' },
  '395': { city: 'Surat', state: 'Gujarat' },
  '360': { city: 'Rajkot', state: 'Gujarat' },
  '361': { city: 'Jamnagar', state: 'Gujarat' },
  '364': { city: 'Bhavnagar', state: 'Gujarat' },

  // West Bengal & East (70-74)
  '700': { city: 'Kolkata', state: 'West Bengal' },
  '711': { city: 'Howrah', state: 'West Bengal' },
  '712': { city: 'Hooghly', state: 'West Bengal' },
  '713': { city: 'Durgapur / Asansol', state: 'West Bengal' },
  '734': { city: 'Siliguri', state: 'West Bengal' },

  // Kerala (67-69)
  '682': { city: 'Kochi / Ernakulam', state: 'Kerala' },
  '695': { city: 'Thiruvananthapuram', state: 'Kerala' },
  '680': { city: 'Thrissur', state: 'Kerala' },
  '673': { city: 'Kozhikode', state: 'Kerala' },
  '670': { city: 'Kannur', state: 'Kerala' },
  '686': { city: 'Kottayam', state: 'Kerala' },

  // Rajasthan (30-34)
  '302': { city: 'Jaipur', state: 'Rajasthan' },
  '342': { city: 'Jodhpur', state: 'Rajasthan' },
  '313': { city: 'Udaipur', state: 'Rajasthan' },
  '324': { city: 'Kota', state: 'Rajasthan' },

  // Punjab, Chandigarh, Haryana (12-16)
  '160': { city: 'Chandigarh', state: 'Chandigarh' },
  '141': { city: 'Ludhiana', state: 'Punjab' },
  '143': { city: 'Amritsar', state: 'Punjab' },
  '144': { city: 'Jalandhar', state: 'Punjab' },
  '134': { city: 'Panchkula', state: 'Haryana' },
  '132': { city: 'Karnal / Panipat', state: 'Haryana' },

  // Uttar Pradesh & Uttarakhand (20-28)
  '226': { city: 'Lucknow', state: 'Uttar Pradesh' },
  '208': { city: 'Kanpur', state: 'Uttar Pradesh' },
  '221': { city: 'Varanasi', state: 'Uttar Pradesh' },
  '282': { city: 'Agra', state: 'Uttar Pradesh' },
  '250': { city: 'Meerut', state: 'Uttar Pradesh' },
  '248': { city: 'Dehradun', state: 'Uttarakhand' },
  '249': { city: 'Haridwar / Rishikesh', state: 'Uttarakhand' },

  // Madhya Pradesh (45-48)
  '452': { city: 'Indore', state: 'Madhya Pradesh' },
  '462': { city: 'Bhopal', state: 'Madhya Pradesh' },
  '482': { city: 'Jabalpur', state: 'Madhya Pradesh' },
  '474': { city: 'Gwalior', state: 'Madhya Pradesh' },

  // Bihar & Jharkhand (80-83)
  '800': { city: 'Patna', state: 'Bihar' },
  '834': { city: 'Ranchi', state: 'Jharkhand' },
  '831': { city: 'Jamshedpur', state: 'Jharkhand' },

  // Odisha (75-76)
  '751': { city: 'Bhubaneswar', state: 'Odisha' },
  '753': { city: 'Cuttack', state: 'Odisha' },
};

// State fallback by 2-digit PIN code circle
const STATE_2DIGIT_MAP: Record<string, { city: string; state: string }> = {
  '11': { city: 'Delhi', state: 'Delhi' },
  '12': { city: 'Haryana', state: 'Haryana' },
  '13': { city: 'Haryana', state: 'Haryana' },
  '14': { city: 'Punjab', state: 'Punjab' },
  '15': { city: 'Punjab', state: 'Punjab' },
  '16': { city: 'Chandigarh', state: 'Chandigarh' },
  '17': { city: 'Shimla', state: 'Himachal Pradesh' },
  '18': { city: 'Jammu', state: 'Jammu and Kashmir' },
  '19': { city: 'Srinagar', state: 'Jammu and Kashmir' },
  '20': { city: 'Ghaziabad', state: 'Uttar Pradesh' },
  '21': { city: 'Allahabad', state: 'Uttar Pradesh' },
  '22': { city: 'Lucknow', state: 'Uttar Pradesh' },
  '23': { city: 'Bareilly', state: 'Uttar Pradesh' },
  '24': { city: 'Dehradun', state: 'Uttarakhand' },
  '25': { city: 'Meerut', state: 'Uttar Pradesh' },
  '26': { city: 'Faizabad', state: 'Uttar Pradesh' },
  '27': { city: 'Gorakhpur', state: 'Uttar Pradesh' },
  '28': { city: 'Agra', state: 'Uttar Pradesh' },
  '30': { city: 'Jaipur', state: 'Rajasthan' },
  '31': { city: 'Udaipur', state: 'Rajasthan' },
  '32': { city: 'Kota', state: 'Rajasthan' },
  '33': { city: 'Bikaner', state: 'Rajasthan' },
  '34': { city: 'Jodhpur', state: 'Rajasthan' },
  '36': { city: 'Rajkot', state: 'Gujarat' },
  '37': { city: 'Jamnagar', state: 'Gujarat' },
  '38': { city: 'Ahmedabad', state: 'Gujarat' },
  '39': { city: 'Surat', state: 'Gujarat' },
  '40': { city: 'Mumbai', state: 'Maharashtra' },
  '41': { city: 'Pune', state: 'Maharashtra' },
  '42': { city: 'Nashik', state: 'Maharashtra' },
  '43': { city: 'Aurangabad', state: 'Maharashtra' },
  '44': { city: 'Nagpur', state: 'Maharashtra' },
  '45': { city: 'Indore', state: 'Madhya Pradesh' },
  '46': { city: 'Bhopal', state: 'Madhya Pradesh' },
  '47': { city: 'Gwalior', state: 'Madhya Pradesh' },
  '48': { city: 'Jabalpur', state: 'Madhya Pradesh' },
  '49': { city: 'Raipur', state: 'Chhattisgarh' },
  '50': { city: 'Hyderabad', state: 'Telangana' },
  '51': { city: 'Kurnool', state: 'Andhra Pradesh' },
  '52': { city: 'Vijayawada', state: 'Andhra Pradesh' },
  '53': { city: 'Visakhapatnam', state: 'Andhra Pradesh' },
  '56': { city: 'Bengaluru', state: 'Karnataka' },
  '57': { city: 'Mysuru', state: 'Karnataka' },
  '58': { city: 'Hubballi', state: 'Karnataka' },
  '59': { city: 'Belagavi', state: 'Karnataka' },
  '60': { city: 'Chennai', state: 'Tamil Nadu' },
  '61': { city: 'Thanjavur', state: 'Tamil Nadu' },
  '62': { city: 'Madurai', state: 'Tamil Nadu' },
  '63': { city: 'Salem', state: 'Tamil Nadu' },
  '64': { city: 'Coimbatore', state: 'Tamil Nadu' },
  '67': { city: 'Calicut', state: 'Kerala' },
  '68': { city: 'Kochi', state: 'Kerala' },
  '69': { city: 'Trivandrum', state: 'Kerala' },
  '70': { city: 'Kolkata', state: 'West Bengal' },
  '71': { city: 'Howrah', state: 'West Bengal' },
  '72': { city: 'Midnapore', state: 'West Bengal' },
  '73': { city: 'Siliguri', state: 'West Bengal' },
  '74': { city: '24 Parganas', state: 'West Bengal' },
  '75': { city: 'Bhubaneswar', state: 'Odisha' },
  '76': { city: 'Berhampur', state: 'Odisha' },
  '77': { city: 'Sambalpur', state: 'Odisha' },
  '78': { city: 'Guwahati', state: 'Assam' },
  '79': { city: 'Shillong / Imphal', state: 'Meghalaya' },
  '80': { city: 'Patna', state: 'Bihar' },
  '81': { city: 'Bhagalpur', state: 'Bihar' },
  '82': { city: 'Gaya', state: 'Bihar' },
  '83': { city: 'Ranchi', state: 'Jharkhand' },
  '84': { city: 'Muzaffarpur', state: 'Bihar' },
  '85': { city: 'Dhanbad', state: 'Jharkhand' },
};

export interface PincodeLookupResult {
  valid: boolean;
  city: string;
  state: string;
  district?: string;
  postOfficeName?: string;
  source: 'api' | 'dictionary';
  message?: string;
}

// In-memory cache for fast lookups
const lookupCache = new Map<string, PincodeLookupResult>();

/**
 * Automatically fetch city and state from an Indian 6-digit PIN code (Sender Origin).
 */
export async function lookupIndianPincode(pincode: string): Promise<PincodeLookupResult> {
  const clean = (pincode || '').trim().replace(/\D/g, '');
  
  // Indian civilian PIN codes are strictly 6 digits starting with 1 to 8
  if (!/^[1-8]\d{5}$/.test(clean)) {
    return {
      valid: false,
      city: '',
      state: '',
      source: 'dictionary',
      message: 'Invalid Indian PIN code (must be 6 digits starting with 1-8).',
    };
  }

  if (lookupCache.has(clean)) {
    return lookupCache.get(clean)!;
  }

  let apiAttempted = false;

  // 1. Try Live India Post API
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    const res = await fetch(`https://api.postalpincode.in/pincode/${clean}`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      apiAttempted = true;
      const data = await res.json();
      
      if (Array.isArray(data) && data[0]?.Status === 'Success' && Array.isArray(data[0]?.PostOffice) && data[0].PostOffice.length > 0) {
        const po = data[0].PostOffice[0];
        const district = po.District || po.Block || po.Circle || '';
        const state = po.State || '';
        const name = po.Name || '';

        // Match state to canonical state name
        const matchedState = INDIAN_STATES.find(s => s.toLowerCase() === state.toLowerCase()) || state;
        const result: PincodeLookupResult = {
          valid: true,
          city: district || name,
          state: matchedState,
          district: district,
          postOfficeName: name,
          source: 'api',
          message: `Verified: ${district ? district + ', ' : ''}${matchedState}`,
        };
        lookupCache.set(clean, result);
        return result;
      } else if (Array.isArray(data) && (data[0]?.Status === 'Error' || data[0]?.Message === 'No records found')) {
        // India Post API explicitly confirmed this PIN code does not exist
        const result: PincodeLookupResult = {
          valid: false,
          city: '',
          state: '',
          source: 'api',
          message: 'No Indian post office found for this PIN code.',
        };
        lookupCache.set(clean, result);
        return result;
      }
    }
  } catch {
    // Network offline or timeout - fall through to offline prefix dictionary
  }

  // 2. Offline Fallback: 3-digit prefix mapping
  const prefix3 = clean.slice(0, 3);
  if (PINCODE_PREFIX_MAP[prefix3]) {
    const entry = PINCODE_PREFIX_MAP[prefix3];
    const result: PincodeLookupResult = {
      valid: true,
      city: entry.city,
      state: entry.state,
      district: entry.city,
      source: 'dictionary',
      message: `Verified: ${entry.city}, ${entry.state}`,
    };
    lookupCache.set(clean, result);
    return result;
  }

  // 3. Offline Fallback: 2-digit circle mapping (only if API was not reached)
  if (!apiAttempted) {
    const prefix2 = clean.slice(0, 2);
    if (STATE_2DIGIT_MAP[prefix2]) {
      const entry = STATE_2DIGIT_MAP[prefix2];
      const result: PincodeLookupResult = {
        valid: true,
        city: entry.city,
        state: entry.state,
        district: entry.city,
        source: 'dictionary',
        message: `Verified: ${entry.city}, ${entry.state}`,
      };
      lookupCache.set(clean, result);
      return result;
    }
  }

  // If unrecognized and not in postal database, strictly return invalid
  const result: PincodeLookupResult = {
    valid: false,
    city: '',
    state: '',
    source: 'dictionary',
    message: 'Unrecognized or invalid Indian PIN code.',
  };
  lookupCache.set(clean, result);
  return result;
}

// Validation helpers
export const INVALID_CITY_WORDS = new Set([
  'cage', 'lion', 'tiger', 'test', 'dummy', 'asdf', 'xyz', 'demo', 'null', 'undefined',
  'fake', 'none', 'na', 'n/a', 'sample', 'abc', 'qwerty', 'temp', 'city'
]);

export function validateIndianCity(city: string): { valid: boolean; message?: string } {
  const trimmed = (city || '').trim();
  if (!trimmed) {
    return { valid: false, message: 'Pickup city is required.' };
  }
  if (trimmed.length < 2) {
    return { valid: false, message: 'City name must have at least 2 characters.' };
  }
  if (!/^[a-zA-Z\s.-]{2,50}$/.test(trimmed)) {
    return { valid: false, message: 'City name can only contain letters and spaces.' };
  }
  if (INVALID_CITY_WORDS.has(trimmed.toLowerCase())) {
    return { valid: false, message: `"${trimmed}" is not a recognized Indian city.` };
  }
  return { valid: true };
}

// Collapse to just lowercase letters so spacing/hyphenation/casing never
// causes a false rejection — "tamilnadu", "Tamil-Nadu", and "TAMIL NADU"
// must all resolve the same way as "Tamil Nadu".
function normalizeStateKey(s: string): string {
  return (s || '').trim().toLowerCase().replace(/[^a-z]/g, '');
}

// Official 2-letter state/UT codes (vehicle-registration style) and common
// pre-renaming names, so those resolve to the current canonical name too.
const STATE_ALIASES: Record<string, string> = {
  orissa: 'Odisha', pondicherry: 'Puducherry', uttaranchal: 'Uttarakhand',
  nctofdelhi: 'Delhi', newdelhi: 'Delhi',
  ap: 'Andhra Pradesh', ar: 'Arunachal Pradesh', as: 'Assam', br: 'Bihar',
  ct: 'Chhattisgarh', cg: 'Chhattisgarh', ga: 'Goa', gj: 'Gujarat',
  hr: 'Haryana', hp: 'Himachal Pradesh', jh: 'Jharkhand', ka: 'Karnataka',
  kl: 'Kerala', mp: 'Madhya Pradesh', mh: 'Maharashtra', mn: 'Manipur',
  ml: 'Meghalaya', mz: 'Mizoram', nl: 'Nagaland', or: 'Odisha',
  pb: 'Punjab', rj: 'Rajasthan', sk: 'Sikkim', tn: 'Tamil Nadu',
  ts: 'Telangana', tg: 'Telangana', tr: 'Tripura', up: 'Uttar Pradesh',
  uk: 'Uttarakhand', ut: 'Uttarakhand', wb: 'West Bengal',
  an: 'Andaman and Nicobar Islands', ch: 'Chandigarh',
  dn: 'Dadra and Nagar Haveli and Daman and Diu',
  dd: 'Dadra and Nagar Haveli and Daman and Diu',
  dl: 'Delhi', jk: 'Jammu and Kashmir', la: 'Ladakh', ld: 'Lakshadweep',
  py: 'Puducherry',
};

export function validateIndianState(state: string): { valid: boolean; message?: string; canonical?: string } {
  const trimmed = (state || '').trim();
  if (!trimmed) {
    return { valid: false, message: 'Pickup state is required.' };
  }
  const key = normalizeStateKey(trimmed);
  const exact = INDIAN_STATES.find(s => normalizeStateKey(s) === key);
  if (exact) {
    return { valid: true, canonical: exact };
  }
  if (STATE_ALIASES[key]) {
    return { valid: true, canonical: STATE_ALIASES[key] };
  }
  return { valid: false, message: `"${trimmed}" is not a valid Indian State or Union Territory.` };
}

export function validateIndianPhone(phone: string): { valid: boolean; message?: string } {
  const clean = (phone || '').replace(/[\s-]/g, '');
  if (!clean) {
    return { valid: false, message: 'Mobile number is required.' };
  }
  let tenDigit = clean;
  if (tenDigit.startsWith('+91')) tenDigit = tenDigit.slice(3);
  else if (tenDigit.startsWith('91') && tenDigit.length === 12) tenDigit = tenDigit.slice(2);
  else if (tenDigit.startsWith('0') && tenDigit.length === 11) tenDigit = tenDigit.slice(1);

  if (!/^[6-9]\d{9}$/.test(tenDigit)) {
    return { valid: false, message: 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.' };
  }
  return { valid: true };
}

export function validateEmail(email: string, required = false): { valid: boolean; message?: string } {
  const trimmed = (email || '').trim();
  if (!trimmed) {
    if (required) return { valid: false, message: 'Email address is required.' };
    return { valid: true };
  }
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
    return { valid: false, message: 'Please enter a valid email address (e.g. name@example.com).' };
  }
  return { valid: true };
}

/**
 * Validates destination country-specific postal / ZIP / PIN code.
 */
export function validatePostalCode(postalCode: string, country?: string): { valid: boolean; message?: string } {
  const clean = (postalCode || '').trim();
  if (!clean) {
    return { valid: false, message: 'Postal / ZIP code is required.' };
  }

  const c = (country || '').trim().toLowerCase();

  // 1. United States (US, USA, United States of America)
  if (c === 'united states' || c === 'us' || c === 'usa' || c === 'united states of america') {
    if (!/^\d{5}(-\d{4})?$/.test(clean)) {
      return { 
        valid: false, 
        message: 'Enter a valid 5-digit US ZIP Code (e.g. 90210 or 10001-1234).' 
      };
    }
    if (clean === '00000' || clean.startsWith('00000')) {
      return {
        valid: false,
        message: 'Invalid US ZIP Code (00000 is not a valid delivery zone).'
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

  // 6. European 5-digit countries: Germany, France, Italy, Spain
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

export const GLOBAL_COUNTRY_ISO2: Record<string, string> = {
  'Australia': 'AU', 'Austria': 'AT', 'Bahrain': 'BH', 'Bangladesh': 'BD',
  'Belgium': 'BE', 'Canada': 'CA', 'Denmark': 'DK', 'Finland': 'FI',
  'France': 'FR', 'Germany': 'DE', 'Hong Kong': 'HK', 'Indonesia': 'ID',
  'Ireland': 'IE', 'Italy': 'IT', 'Japan': 'JP', 'Kuwait': 'KW',
  'Malaysia': 'MY', 'Maldives': 'MV', 'Mauritius': 'MU', 'Nepal': 'NP',
  'Netherlands': 'NL', 'New Zealand': 'NZ', 'Norway': 'NO', 'Oman': 'OM',
  'Philippines': 'PH', 'Poland': 'PL', 'Portugal': 'PT', 'Qatar': 'QA',
  'Saudi Arabia': 'SA', 'Singapore': 'SG', 'South Africa': 'ZA',
  'South Korea': 'KR', 'Spain': 'ES', 'Sri Lanka': 'LK', 'Sweden': 'SE',
  'Switzerland': 'CH', 'Thailand': 'TH', 'United Arab Emirates': 'AE',
  'United Kingdom': 'GB', 'United States': 'US', 'Vietnam': 'VN',
  'US': 'US', 'USA': 'US', 'UK': 'GB', 'GB': 'GB', 'UAE': 'AE', 'CA': 'CA',
  'AU': 'AU', 'DE': 'DE', 'FR': 'FR', 'SG': 'SG', 'SA': 'SA', 'NZ': 'NZ',
};

export interface GlobalPostalResult {
  valid: boolean;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  message?: string;
  source?: 'google' | 'zippopotam' | 'nominatim' | 'india_pincode';
}

const globalLookupCache = new Map<string, GlobalPostalResult>();

/**
 * Universal Global Postal Code & Location Lookup.
 * Priority:
 *  1. In-memory cache
 *  2. Indian domestic pincodes (Fast offline dictionary)
 *  3. Google Maps Geocoding API (using provided API key)
 *  4. Zippopotam.us API (Instant zero-latency for 70+ countries)
 *  5. Nominatim / OpenStreetMap structured search (240+ countries)
 */
// Singapore Postal Sectors (First 2 digits of 6-digit postal code)
export const SINGAPORE_POSTAL_SECTORS: Record<string, { region: string; district: string }> = {
  '01': { region: 'Raffles Place / Downtown', district: 'District 01' },
  '02': { region: 'Marina Bay / Cecil', district: 'District 01' },
  '03': { region: 'Marina South', district: 'District 01' },
  '04': { region: 'Raffles Place / Cecil', district: 'District 01' },
  '05': { region: 'People\'s Park / Chinatown', district: 'District 01' },
  '06': { region: 'Shenton Way', district: 'District 01' },
  '07': { region: 'Anson / Tanjong Pagar', district: 'District 02' },
  '08': { region: 'Tanjong Pagar / Chinatown', district: 'District 02' },
  '09': { region: 'Telok Blangah / Harbourfront', district: 'District 04' },
  '10': { region: 'Harbourfront / Sentosa', district: 'District 04' },
  '11': { region: 'Pasir Panjang', district: 'District 05' },
  '12': { region: 'Pasir Panjang / Clementi', district: 'District 05' },
  '13': { region: 'Clementi New Town', district: 'District 05' },
  '14': { region: 'Queenstown', district: 'District 03' },
  '15': { region: 'Queenstown / Alexandra', district: 'District 03' },
  '16': { region: 'Tiong Bahru', district: 'District 03' },
  '17': { region: 'High Street / Beach Road', district: 'District 06' },
  '18': { region: 'Middle Road / Bugis', district: 'District 07' },
  '19': { region: 'Golden Mile / Bugis', district: 'District 07' },
  '20': { region: 'Little India', district: 'District 08' },
  '21': { region: 'Farrer Park / Little India', district: 'District 08' },
  '22': { region: 'Orchard / Cairnhill', district: 'District 09' },
  '23': { region: 'Orchard / River Valley', district: 'District 09' },
  '24': { region: 'Ardmore / Tanglin', district: 'District 10' },
  '25': { region: 'Bukit Timah / Tanglin', district: 'District 10' },
  '26': { region: 'Holland Road', district: 'District 10' },
  '27': { region: 'Holland / Bukit Timah', district: 'District 10' },
  '28': { region: 'Watten Estate / Novena', district: 'District 11' },
  '29': { region: 'Novena', district: 'District 11' },
  '30': { region: 'Thomson / Novena', district: 'District 11' },
  '31': { region: 'Toa Payoh', district: 'District 12' },
  '32': { region: 'Toa Payoh / Balestier', district: 'District 12' },
  '33': { region: 'Balestier', district: 'District 12' },
  '34': { region: 'Macpherson', district: 'District 13' },
  '35': { region: 'Braddell', district: 'District 13' },
  '36': { region: 'Potong Pasir', district: 'District 13' },
  '37': { region: 'Macpherson / Potong Pasir', district: 'District 13' },
  '38': { region: 'Geylang', district: 'District 14' },
  '39': { region: 'Geylang / Paya Lebar', district: 'District 14' },
  '40': { region: 'Eunos', district: 'District 14' },
  '41': { region: 'Paya Lebar / Kembangan', district: 'District 14' },
  '42': { region: 'Katong', district: 'District 15' },
  '43': { region: 'Marine Parade / Katong', district: 'District 15' },
  '44': { region: 'Marine Parade / Amber', district: 'District 15' },
  '45': { region: 'Marine Parade / Siglap', district: 'District 15' },
  '46': { region: 'Bedok', district: 'District 16' },
  '47': { region: 'Bedok / Upper East Coast', district: 'District 16' },
  '48': { region: 'Bedok / Eastwood', district: 'District 16' },
  '49': { region: 'Loyang', district: 'District 17' },
  '50': { region: 'Changi', district: 'District 17' },
  '51': { region: 'Pasir Ris', district: 'District 18' },
  '52': { region: 'Tampines', district: 'District 18' },
  '53': { region: 'Serangoon / Hougang', district: 'District 19' },
  '54': { region: 'Sengkang', district: 'District 19' },
  '55': { region: 'Serangoon Garden / Hougang', district: 'District 19' },
  '56': { region: 'Bishan', district: 'District 20' },
  '57': { region: 'Ang Mo Kio / Bishan', district: 'District 20' },
  '58': { region: 'Upper Bukit Timah', district: 'District 21' },
  '59': { region: 'Clementi Park / Upper Bukit Timah', district: 'District 21' },
  '60': { region: 'Jurong', district: 'District 22' },
  '61': { region: 'Jurong West', district: 'District 22' },
  '62': { region: 'Tuas', district: 'District 22' },
  '63': { region: 'Tuas / Jurong', district: 'District 22' },
  '64': { region: 'Boon Lay / Jurong', district: 'District 22' },
  '65': { region: 'Bukit Batok', district: 'District 23' },
  '66': { region: 'Hillview / Dairy Farm', district: 'District 23' },
  '67': { region: 'Bukit Panjang', district: 'District 23' },
  '68': { region: 'Choa Chu Kang', district: 'District 23' },
  '69': { region: 'Lim Chu Kang', district: 'District 24' },
  '70': { region: 'Tengah', district: 'District 24' },
  '71': { region: 'Lim Chu Kang / Tengah', district: 'District 24' },
  '72': { region: 'Kranji', district: 'District 25' },
  '73': { region: 'Woodlands', district: 'District 25' },
  '75': { region: 'Yishun / Sembawang', district: 'District 27' },
  '76': { region: 'Sembawang', district: 'District 27' },
  '77': { region: 'Upper Thomson', district: 'District 26' },
  '78': { region: 'Springleaf', district: 'District 26' },
  '79': { region: 'Seletar', district: 'District 28' },
  '80': { region: 'Yio Chu Kang / Seletar', district: 'District 28' },
  '81': { region: 'Changi Airport', district: 'District 17' },
  '82': { region: 'Punggol', district: 'District 19' },
};

export async function lookupGlobalPostalCode(
  postalCode: string, 
  country?: string
): Promise<GlobalPostalResult> {
  const clean = (postalCode || '').trim();
  if (!clean || clean.length < 2) {
    return { valid: false, message: 'Postal code too short' };
  }

  const countryClean = (country || '').trim();
  const cLower = countryClean.toLowerCase();
  const cacheKey = `${clean.toUpperCase()}__${cLower}`;

  if (globalLookupCache.has(cacheKey)) {
    return globalLookupCache.get(cacheKey)!;
  }

  // 1. India domestic quick lookup
  if (cLower === 'india' || cLower === 'in') {
    if (/^\d{6}$/.test(clean)) {
      const inRes = await lookupIndianPincode(clean);
      if (inRes.valid) {
        const result: GlobalPostalResult = {
          valid: true,
          city: inRes.city,
          state: inRes.state,
          postal_code: clean,
          country: 'India',
          source: 'india_pincode',
        };
        globalLookupCache.set(cacheKey, result);
        return result;
      }
    }
  }

  // 2. Singapore domestic instant sector lookup
  if (cLower === 'singapore' || cLower === 'sg') {
    const digitsOnly = clean.replace(/\D/g, '');
    if (digitsOnly.length === 6 || digitsOnly.length === 2) {
      const sec = digitsOnly.slice(0, 2);
      if (SINGAPORE_POSTAL_SECTORS[sec]) {
        const entry = SINGAPORE_POSTAL_SECTORS[sec];
        const result: GlobalPostalResult = {
          valid: true,
          city: 'Singapore',
          state: entry.region,
          postal_code: clean,
          country: 'Singapore',
          source: 'nominatim',
        };
        globalLookupCache.set(cacheKey, result);
        return result;
      }
    }
  }

  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';

  // 2. Google Maps Geocoding API
  if (apiKey) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const query = `${clean}, ${countryClean || ''}`.trim();
      const gRes = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&key=${apiKey}`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);
      if (gRes.ok) {
        const gData = await gRes.json();
        if (gData.status === 'OK' && gData.results && gData.results.length > 0) {
          const res = gData.results[0];
          let city = '';
          let state = '';
          for (const comp of res.address_components || []) {
            const types: string[] = comp.types || [];
            if (types.includes('locality') || types.includes('postal_town') || types.includes('sublocality_level_1')) {
              city = city || comp.long_name;
            }
            if (types.includes('administrative_area_level_1')) {
              state = comp.long_name;
            }
          }
          if (city || state) {
            const result: GlobalPostalResult = {
              valid: true,
              city: city || state,
              state,
              postal_code: clean,
              country: countryClean,
              source: 'google',
            };
            globalLookupCache.set(cacheKey, result);
            return result;
          }
        }
      }
    } catch {
      // Fallback
    }
  }

  // 3. Zippopotam.us lookup
  const iso2 = GLOBAL_COUNTRY_ISO2[countryClean] || GLOBAL_COUNTRY_ISO2[Object.keys(GLOBAL_COUNTRY_ISO2).find(k => k.toLowerCase() === cLower) || ''] || '';
  if (iso2) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      let zipQuery = clean;
      // Canada uses FSA (first 3 chars) for Zippopotam
      if (iso2.toUpperCase() === 'CA') {
        zipQuery = clean.replace(/\s/g, '').slice(0, 3);
      }
      const zRes = await fetch(
        `https://api.zippopotam.us/${iso2.toLowerCase()}/${encodeURIComponent(zipQuery)}`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);
      if (zRes.ok) {
        const zData = await zRes.json();
        const places = zData.places || [];
        if (places.length > 0) {
          const place = places[0];
          const cityName = (place['place name'] || '').split('(')[0].trim();
          const stateName = place['state'] || place['state abbreviation'] || '';
          const result: GlobalPostalResult = {
            valid: true,
            city: cityName,
            state: stateName,
            postal_code: clean,
            country: countryClean,
            source: 'zippopotam',
          };
          globalLookupCache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fallback
    }
  }

  // 4. Nominatim / OpenStreetMap structured search fallback
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const nUrl = `https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(clean)}&country=${encodeURIComponent(countryClean)}&format=json&addressdetails=1`;
    const nRes = await fetch(nUrl, {
      signal: controller.signal,
      headers: { 'Accept': 'application/json' },
    });
    clearTimeout(timeout);
    if (nRes.ok) {
      const nData = await nRes.json();
      if (Array.isArray(nData) && nData.length > 0) {
        const addr = nData[0].address || {};
        const city = addr.city || addr.town || addr.village || addr.municipality || addr.county || '';
        let state = addr.state || addr.province || addr.state_district || '';
        if (!state) {
          state = addr.suburb || addr.neighbourhood || addr.quarter || addr.district || addr.borough || '';
        }
        if (city || state) {
          const result: GlobalPostalResult = {
            valid: true,
            city: city || state,
            state: state || city,
            postal_code: clean,
            country: countryClean,
            source: 'nominatim',
          };
          globalLookupCache.set(cacheKey, result);
          return result;
        }
      }
    }
  } catch {
    //
  }

  return { valid: false, message: 'Could not resolve city/state automatically' };
}


