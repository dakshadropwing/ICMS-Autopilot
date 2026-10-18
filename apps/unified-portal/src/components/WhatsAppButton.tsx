'use client';

import { useTenantConfig } from '@/contexts/TenantConfigContext';

export function WhatsAppIcon({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M16 2C8.28 2 2 8.28 2 16c0 2.46.67 4.86 1.93 6.96L2 30l7.27-1.9A13.94 13.94 0 0016 30c7.72 0 14-6.28 14-14S23.72 2 16 2zm0 25.6a11.58 11.58 0 01-5.89-1.61l-.42-.25-4.32 1.13 1.15-4.2-.27-.44A11.6 11.6 0 014.4 16C4.4 9.6 9.6 4.4 16 4.4S27.6 9.6 27.6 16 22.4 27.6 16 27.6zm6.37-8.68c-.35-.17-2.06-1.02-2.38-1.13-.32-.12-.55-.17-.78.17-.23.35-.9 1.13-1.1 1.37-.2.23-.4.26-.75.09a9.47 9.47 0 01-2.8-1.73 10.5 10.5 0 01-1.93-2.41c-.2-.35-.02-.53.15-.7.15-.15.35-.4.52-.6.17-.2.23-.35.35-.58.12-.23.06-.44-.03-.61-.09-.17-.78-1.88-1.07-2.57-.28-.67-.57-.58-.78-.59h-.66c-.23 0-.6.09-.91.44-.32.35-1.21 1.19-1.21 2.9s1.24 3.36 1.41 3.59c.17.23 2.44 3.73 5.92 5.23.83.36 1.47.57 1.98.73.83.26 1.59.22 2.19.13.67-.1 2.06-.84 2.35-1.66.29-.81.29-1.51.2-1.66-.09-.14-.32-.23-.67-.4z"/>
    </svg>
  );
}

export default function WhatsAppButton({ message }: { message?: string }) {
  const { config } = useTenantConfig();
  const companyName = config?.branding?.white_label_portal_name || config?.company_name || 'us';
  const phone = config?.phone?.replace(/\D/g, '') || '';

  // Don't render if no tenant phone is configured
  if (!phone) return null;

  const defaultMessage = `Hi ${companyName}! I'd like to enquire about shipping.`;
  const encodedMsg = encodeURIComponent(message ?? defaultMessage);

  return (
    <a
      href={`https://wa.me/${phone}?text=${encodedMsg}`}
      target="_blank"
      rel="noopener noreferrer"
      // On mobile: bottom-20 left-4 so it doesn't overlap bottom action bars or form buttons
      // On desktop: bottom-6 right-6
      className="fixed bottom-20 sm:bottom-6 left-4 sm:left-auto sm:right-6 z-40 w-13 h-13 sm:w-14 sm:h-14 bg-[#25D366] hover:bg-[#1ebe58] rounded-full shadow-lg flex items-center justify-center transition-all duration-200 hover:scale-105 hover:shadow-xl active:scale-95"
      title="Chat on WhatsApp"
      aria-label="Chat on WhatsApp"
    >
      <WhatsAppIcon size={26} className="text-white sm:w-7 sm:h-7" />
    </a>
  );
}
