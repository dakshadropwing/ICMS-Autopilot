/**
 * Field operation constants
 */

export const NDR_REASONS = [
  'customer_unavailable',
  'wrong_address',
  'phone_unreachable',
  'customer_refused',
  'payment_issue',
  'customs_issue',
  'restricted_item',
  'other',
] as const;

export const NDR_ACTIONS = [
  'retry_delivery',
  'contact_customer',
  'reschedule',
  'hold',
  'return_to_origin',
  'escalate',
] as const;
