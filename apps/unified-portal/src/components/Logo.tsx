/**
 * UniEx professional logo component.
 * Use <Logo /> in navbar, footer, and auth pages.
 */
interface LogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
}

import { useTenantConfig } from "@/contexts/TenantConfigContext";

export default function Logo({ variant = 'dark', size = 'md' }: LogoProps) {
  const { config } = useTenantConfig();

  const textColor = variant === 'light' ? '#FFFFFF' : '#171A17';
  const subColor = variant === 'light' ? 'rgba(255,255,255,0.65)' : '#6B716B';
  const accentColor = 'var(--brand-blue, #2C6E35)';

  const dims = size === 'sm'
    ? { w: 110, h: 36, ico: 26, font1: 17, font2: 8, x1: 34, y1: 18, y2: 29 }
    : size === 'lg'
    ? { w: 172, h: 56, ico: 40, font1: 26, font2: 11, x1: 52, y1: 27, y2: 44 }
    : { w: 142, h: 46, ico: 32, font1: 21, font2: 9, x1: 42, y1: 22, y2: 36 };

  const { w, h, ico, font1, font2, x1, y1, y2 } = dims;
  const cy = h / 2;
  const cx = ico / 2;

  const displayName = config?.branding?.white_label_portal_name || config?.company_name || 'Courier';

  if (config?.branding?.logo_url) {
    return (
      <img
        src={config.branding.logo_url}
        alt={displayName}
        style={{ height: h, objectFit: 'contain' }}
      />
    );
  }

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label={displayName}
      role="img"
    >
      {/* Icon — stylised box with arrow */}
      <rect x={2} y={cy - ico / 2} width={ico - 4} height={ico - 4} rx="5" fill={accentColor} />
      {/* Box lid line */}
      <line
        x1={2} y1={cy - ico / 2 + (ico - 4) * 0.38}
        x2={ico - 2} y2={cy - ico / 2 + (ico - 4) * 0.38}
        stroke="white" strokeWidth="1.5"
      />
      {/* Centre seam */}
      <line
        x1={(ico - 4) / 2 + 2} y1={cy - ico / 2 + (ico - 4) * 0.38}
        x2={(ico - 4) / 2 + 2} y2={cy + ico / 2 - 2}
        stroke="white" strokeWidth="1.5"
      />
      {/* Wordmark */}
      <text
        x={x1}
        y={y1}
        fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
        fontSize={font1}
        fontWeight="800"
        fill={textColor}
        letterSpacing="-0.4"
      >
        {displayName}
      </text>
      <text
        x={x1}
        y={y2}
        fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
        fontSize={font2}
        fontWeight="600"
        fill={subColor}
        letterSpacing="1.2"
      >
        COURIER &amp; LOGISTICS
      </text>
    </svg>
  );
}
