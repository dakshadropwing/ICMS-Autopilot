/**
 * UniEx professional logo component.
 * Use <Logo /> in navbar, footer, and auth pages.
 */
interface LogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  priority?: boolean;
  className?: string;
}

import React from 'react';
import { useTenantConfig } from "@/contexts/TenantConfigContext";

const DIMS = {
  sm: { h: 32, icon: 28, titleSize: 'text-lg', subSize: 'text-[8.5px]' },
  md: { h: 40, icon: 34, titleSize: 'text-xl', subSize: 'text-[9.5px]' },
  lg: { h: 50, icon: 42, titleSize: 'text-2xl', subSize: 'text-[11px]' },
} as const;

export default function Logo({
  variant = 'dark',
  size = 'md',
  priority = false,
  className = '',
}: LogoProps) {
  const { config, isShippySoft } = useTenantConfig();
  const displayName = config?.branding?.white_label_portal_name || config?.company_name || (isShippySoft ? 'Shippy Soft' : 'ICMS-AUTOPILOT');

  // White-label tenant uploaded logo always takes precedence
  if (config?.branding?.logo_url) {
    return (
      <img
        src={config.branding.logo_url}
        alt={displayName}
        className={`object-contain ${className}`}
        style={{ height: DIMS[size].h }}
      />
    );
  }

  const isLight = variant === 'light';
  const { h, icon, titleSize, subSize } = DIMS[size];

  if (isShippySoft) {
    return (
      <div
        className={`inline-flex items-center gap-2.5 select-none ${className}`}
        style={{ height: h }}
        aria-label="Shippy Soft — Smart International Express & Logistics"
      >
        {/* Dynamic Emblem Icon in Blue with Yellow Speed Chevron */}
        <div
          className="relative flex shrink-0 items-center justify-center rounded-xl overflow-hidden shadow-xs"
          style={{
            width: icon,
            height: icon,
            background: isLight
              ? 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)'
              : 'linear-gradient(135deg, #2563EB 0%, #1E40AF 100%)',
            boxShadow: isLight
              ? '0 2px 8px rgba(37, 99, 235, 0.35)'
              : '0 2px 6px rgba(30, 64, 175, 0.25)',
          }}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-3/5 h-3/5 text-white"
          >
            <path
              d="M16 3L28 9V23L16 29L4 23V9L16 3Z"
              stroke="white"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path d="M16 15L27 9" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M16 15L5 9" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M16 15V28" stroke="white" strokeWidth="2" strokeLinecap="round" />
            <path
              d="M11 19L16 16L21 19"
              stroke="#FACC15"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Corporate Brand Typography: Shippy Soft in Blue & Yellow */}
        <div className="flex flex-col justify-center text-left">
          <div className="flex items-baseline gap-1 leading-none">
            <span
              className={`font-black tracking-tight font-sans ${titleSize} ${
                isLight ? 'text-white' : 'text-blue-600'
              }`}
            >
              Shippy
            </span>
            <span
              className={`font-black tracking-tight font-sans ${titleSize} ${
                isLight ? 'text-yellow-400' : 'text-amber-500'
              }`}
            >
              Soft
            </span>
          </div>
          <span
            className={`font-bold tracking-widest uppercase font-sans mt-0.5 leading-tight ${subSize} ${
              isLight ? 'text-blue-200/80' : 'text-slate-500'
            }`}
          >
            Smart Express & Logistics
          </span>
        </div>
      </div>
    );
  }

  // Classic UniEx Brand Logo
  return (
    <div
      className={`inline-flex items-center gap-2.5 select-none ${className}`}
      style={{ height: h }}
      aria-label="ICMS-AUTOPILOT — International Express & Cargo"
    >
      <div
        className="relative flex shrink-0 items-center justify-center rounded-xl overflow-hidden shadow-xs"
        style={{
          width: icon,
          height: icon,
          background: isLight
            ? 'linear-gradient(135deg, #22C55E 0%, #15803D 100%)'
            : 'linear-gradient(135deg, #2C6E35 0%, #166534 100%)',
          boxShadow: isLight
            ? '0 2px 8px rgba(34, 197, 94, 0.35)'
            : '0 2px 6px rgba(44, 110, 53, 0.25)',
        }}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-3/5 h-3/5 text-white"
        >
          <path
            d="M16 3L28 9V23L16 29L4 23V9L16 3Z"
            stroke="white"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M16 15L27 9" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M16 15L5 9" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M16 15V28" stroke="white" strokeWidth="2" strokeLinecap="round" />
          <path
            d="M11 19L16 16L21 19"
            stroke="#FDE047"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className="flex flex-col justify-center text-left">
        <div className="flex items-baseline gap-1 leading-none">
          <span
            className={`font-extrabold tracking-tight font-sans ${titleSize} ${
              isLight ? 'text-white' : 'text-slate-900'
            }`}
          >
            ICMS-AUTOPILOT
          </span>
          <span
            className={`font-bold tracking-tight font-sans ${titleSize} ${
              isLight ? 'text-emerald-400' : 'text-emerald-700'
            }`}
          >
            Logistics
          </span>
        </div>
        <span
          className={`font-bold tracking-widest uppercase font-sans mt-0.5 leading-tight ${subSize} ${
            isLight ? 'text-emerald-200/80' : 'text-slate-500'
          }`}
        >
          International Express
        </span>
      </div>
    </div>
  );
}
