/**
 * Vendor "logo" for a courier result card.
 *
 * Renders an authentic branded monogram badge or chip in each carrier's official
 * brand color scheme (DHL, FedEx, UPS, Aramex, Atlantic).
 */
import React from 'react';

export interface CourierBrand {
  name: string;
  shortName: string;
  bg: string;
  fg: string;
  accent?: string;
  border?: string;
}

export const COURIER_BRANDS: Record<string, CourierBrand> = {
  DHL: {
    name: 'DHL Express',
    shortName: 'DHL',
    bg: '#D40511',
    fg: '#FFCC00',
    accent: '#BA0C12',
    border: '#E8A0A0',
  },
  FedEx: {
    name: 'FedEx Priority',
    shortName: 'FedEx',
    bg: '#4D148C',
    fg: '#FFFFFF',
    accent: '#FF6600',
    border: '#B39DDB',
  },
  UPS: {
    name: 'UPS Express',
    shortName: 'UPS',
    bg: '#351C15',
    fg: '#FFB500',
    accent: '#23120E',
    border: '#BCAAA4',
  },
  Aramex: {
    name: 'Aramex',
    shortName: 'Aramex',
    bg: '#EA8A0B',
    fg: '#FFFFFF',
    accent: '#D07604',
    border: '#FFE0B2',
  },
  Atlantic: {
    name: 'Atlantic Economy',
    shortName: 'Atlantic',
    bg: '#0055A5',
    fg: '#FFFFFF',
    accent: '#003F7A',
    border: '#90CAF9',
  },
};

const FALLBACK_BRAND: CourierBrand = {
  name: 'Direct Express',
  shortName: 'EXP',
  bg: '#255E2D',
  fg: '#FFFFFF',
  accent: '#1A4A22',
  border: '#A5D6A7',
};

export function resolveCourierBrand(rawName?: string | null): CourierBrand {
  if (!rawName) return FALLBACK_BRAND;
  const n = rawName.toLowerCase();
  if (n.includes('dhl')) return COURIER_BRANDS.DHL;
  if (n.includes('fedex') || n.includes('fx')) return COURIER_BRANDS.FedEx;
  if (n.includes('ups')) return COURIER_BRANDS.UPS;
  if (n.includes('aramex') || n.includes('arx')) return COURIER_BRANDS.Aramex;
  if (n.includes('atlantic') || n.includes('atl')) return COURIER_BRANDS.Atlantic;
  return COURIER_BRANDS[rawName] ?? {
    name: rawName,
    shortName: rawName.slice(0, 3).toUpperCase(),
    bg: '#334155',
    fg: '#FFFFFF',
  };
}

export interface CourierLogoProps {
  name: string;
  size?: number;
  variant?: 'mark' | 'badge';
  className?: string;
}

export default function CourierLogo({
  name,
  size = 36,
  variant = 'mark',
  className = '',
}: CourierLogoProps) {
  const brand = resolveCourierBrand(name);
  const text = brand.shortName;
  const isLong = text.length > 3;
  const hPad = isLong ? Math.max(8, Math.round(size * 0.28)) : 0;
  const fontSize = Math.max(10, Math.round(size * (text.length > 6 ? 0.33 : 0.36)));

  if (variant === 'badge') {
    return (
      <div
        className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-slate-200/80 bg-white shadow-2xs ${className}`}
      >
        <span
          className="inline-flex shrink-0 items-center justify-center font-extrabold tracking-tight shadow-xs select-none whitespace-nowrap"
          style={{
            height: size,
            minWidth: size,
            width: isLong ? 'auto' : size,
            paddingLeft: hPad,
            paddingRight: hPad,
            borderRadius: Math.round(size / 2),
            backgroundColor: brand.bg,
            color: brand.fg,
            fontSize,
          }}
          aria-hidden="true"
        >
          {text}
        </span>
        <div className="flex flex-col text-left">
          <span className="text-xs font-bold text-slate-900 leading-tight">
            {name || brand.name}
          </span>
          <span className="text-[10px] font-medium text-slate-500 leading-tight">
            Official Partner
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center font-extrabold tracking-tight shadow-xs select-none whitespace-nowrap ${className}`}
      style={{
        height: size,
        minWidth: size,
        width: isLong ? 'auto' : size,
        paddingLeft: hPad,
        paddingRight: hPad,
        borderRadius: Math.round(size / 2),
        backgroundColor: brand.bg,
        color: brand.fg,
        fontSize,
      }}
      aria-label={`${brand.name} logo`}
    >
      {text}
    </div>
  );
}

