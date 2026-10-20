/**
 * UniEx professional logo component.
 * Use <Logo /> in navbar, footer, and auth pages.
 */
interface LogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  priority?: boolean;
}

import Image from 'next/image';
import { useTenantConfig } from "@/contexts/TenantConfigContext";

// The lockup image is 577x204 (~2.83:1). Heights below are chosen to match
// the previous SVG wordmark's footprint at each size so surrounding layout
// (navbar height, footer spacing) doesn't shift.
const ASPECT = 577 / 204;
const HEIGHTS = { sm: 32, md: 40, lg: 52 } as const;

export default function Logo({ variant = 'dark', size = 'md', priority = false }: LogoProps) {
  const { config } = useTenantConfig();

  const displayName = config?.branding?.white_label_portal_name || config?.company_name || 'Uniex Courier';

  // A tenant that has uploaded their own white-label logo always wins.
  if (config?.branding?.logo_url) {
    return (
      <img
        src={config.branding.logo_url}
        alt={displayName}
        style={{ height: HEIGHTS[size], objectFit: 'contain' }}
      />
    );
  }

  const h = HEIGHTS[size];
  const w = Math.round(h * ASPECT);

  const logoImg = (
    <Image
      src="/images/uniex-courier-logo.png"
      alt="UniEx Courier"
      width={w}
      height={h}
      priority={priority}
      style={{ width: 'auto', height: 'auto', maxHeight: `${h}px`, objectFit: 'contain', display: 'block' }}
    />
  );

  // On dark surfaces (the green footer) the logo's own green wordmark loses
  // contrast, so it sits on a small white plate — the same fix real brand
  // guidelines use for a lockup that isn't available in a reversed colourway.
  if (variant === 'light') {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          background: '#FFFFFF',
          borderRadius: '8px',
          padding: '6px 12px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
        }}
      >
        {logoImg}
      </span>
    );
  }

  return logoImg;
}
