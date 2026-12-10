import type { Metadata, Viewport } from "next";
import "./globals.css";
import NavbarClient from "@/components/NavbarClient";
import WebsiteAssistantGate from "@/components/WebsiteAssistantGate";
import ScrollToTop from "@/components/ScrollToTop";
import MaintenanceGate from "@/components/MaintenanceGate";
import { AuthProvider } from "@/contexts/AuthContext";
import { BookingSessionProvider } from "@/contexts/BookingSessionContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";
import { FeatureFlagsProvider } from "@/contexts/FeatureFlagsContext";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

import { getApiBaseUrl } from "@/lib/api";
import { Suspense } from "react";
import ParticleBackground from '@/components/ParticleBackground';


export async function generateMetadata(): Promise<Metadata> {
  const domain = process.env.NEXT_PUBLIC_TENANT_DOMAIN || '';
  
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/public/tenant/config?domain=${encodeURIComponent(domain)}`, { next: { revalidate: 60 } });
    if (res.ok) {
      const config = await res.json();
      if (config && config.branding) {
        return {
          title: config.branding.company_name || config.branding.white_label_portal_name || "ICMS-AUTOPILOT — International Courier & Freight",
          description: config.branding.tagline || "Ship worldwide with real-time rates, live tracking, and door-to-door pickup.",
          manifest: "/manifest.json",
          appleWebApp: {
            capable: true,
            statusBarStyle: "default",
            title: config.branding.white_label_portal_name || "ICMS-AUTOPILOT",
          },
          other: {
            "mobile-web-app-capable": "yes",
          },
        };
      }
    }
  } catch (error) {}

  return {
    title: "ICMS-AUTOPILOT — Intelligent Courier & Freight",
    description: "Ship worldwide from India with real-time rates, live tracking, and door-to-door pickup.",
    keywords: "international courier, shipping from India, parcel tracking, icms-autopilot",
    manifest: "/manifest.json",
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "ICMS-AUTOPILOT",
    },
    other: {
      "mobile-web-app-capable": "yes",
    },
  };
}

import { ThemeProvider } from "@/contexts/ThemeContext";

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#1F7A3D" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body
        className="bg-[var(--bg-page)] text-[var(--text-primary)] antialiased font-normal text-base min-h-screen"
        style={{ fontFamily: "var(--font-plus-jakarta), 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}
      >
        <ThemeProvider>
          <TenantConfigProvider>
            <FeatureFlagsProvider>
              <AuthProvider>
                <BookingSessionProvider>
                  <ParticleBackground />
                  <ScrollToTop />
                  <MaintenanceGate />
                  <NavbarClient />
                  <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
                    {children}
                  </Suspense>
                  <WebsiteAssistantGate />
                </BookingSessionProvider>
              </AuthProvider>
            </FeatureFlagsProvider>
          </TenantConfigProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
