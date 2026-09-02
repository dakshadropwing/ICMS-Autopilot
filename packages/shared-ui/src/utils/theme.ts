/**
 * Theme utilities for tenant-aware branding
 *
 * Applies tenant branding colors, logos, and customizations.
 */

import type { TenantBranding } from '@uniex/tenant-config';

export function applyTenantBranding(branding: TenantBranding): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;

  // Set CSS variables for tenant branding
  if (branding.primary_color) {
    root.style.setProperty('--color-primary', branding.primary_color);
  }
  if (branding.secondary_color) {
    root.style.setProperty('--color-secondary', branding.secondary_color);
  }

  // Update favicon
  if (branding.favicon_url) {
    const link = document.querySelector("link[rel*='icon']") as HTMLLinkElement;
    if (link) link.href = branding.favicon_url;
  }

  // Update page title
  if (branding.name) {
    document.title = branding.name;
  }
}

export function getTenantThemeVars(branding: TenantBranding): Record<string, string> {
  return {
    '--color-primary': branding.primary_color || '#0066cc',
    '--color-secondary': branding.secondary_color || '#00cc99',
  };
}
