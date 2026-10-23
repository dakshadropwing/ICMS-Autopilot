export const KYC_MAX_BYTES = 5 * 1024 * 1024;
export const KYC_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

export function validateKycFile(file: File): string | null {
  if (!KYC_ALLOWED_TYPES.includes(file.type)) return 'Only JPG, PNG or PDF files are allowed.';
  if (file.size > KYC_MAX_BYTES) return 'File must be 5 MB or smaller.';
  return null;
}
