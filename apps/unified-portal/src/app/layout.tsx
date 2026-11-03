import type { Metadata, Viewport } from "next";
import { Outfit, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";
import NavbarClient from "@/components/NavbarClient";
import ScrollToTop from "@/components/ScrollToTop";
import MaintenanceGate from "@/components/MaintenanceGate";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantConfigProvider } from "@/contexts/TenantConfigContext";
import { FeatureFlagsProvider } from "@/contexts/FeatureFlagsContext";
import { getApiBaseUrl } from "@/lib/api";
import { Suspense } from "react";
import ParticleBackground from '@/components/ParticleBackground';

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  weight: ["300", "400", "500", "600", "700", "800", "900"],
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});


export async function generateMetadata(): Promise<Metadata> {
  const domain = process.env.NEXT_PUBLIC_TENANT_DOMAIN || '';
  
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/public/tenant/config?domain=${encodeURIComponent(domain)}`, { next: { revalidate: 60 } });
    if (res.ok) {
      const config = await res.json();
      if (config && config.branding) {
        return {
          title: config.branding.company_name || config.branding.white_label_portal_name || "International Courier & Freight",
          description: config.branding.tagline || "Ship worldwide with real-time rates, live tracking, and door-to-door pickup.",
          manifest: "/manifest.json",
          appleWebApp: {
            capable: true,
            statusBarStyle: "default",
            title: config.branding.white_label_portal_name || "CourierApp",
          },
          other: {
            "mobile-web-app-capable": "yes",
          },
        };
      }
    }
  } catch (error) {}

  return {
    title: "Shippy Soft — Global Express & Logistics Management",
    description: "Ship worldwide with real-time rates, live tracking, and door-to-door automated pickup with Shippy Soft.",
    keywords: "shippy soft, international courier, parcel tracking, express logistics",
    manifest: "/manifest.json",
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "Shippy Soft",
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
    <html lang="en" data-theme="light" data-scroll-behavior="smooth" className={`${outfit.variable} ${plusJakarta.variable} ${spaceGrotesk.variable}`}>
      <head>
        <meta name="theme-color" content="#2563EB" />
      </head>
      <body
        className="bg-[var(--bg-page)] text-[var(--text-primary)] antialiased font-normal text-base min-h-screen"
        style={{ fontFamily: "var(--font-jakarta), 'Plus Jakarta Sans', system-ui, sans-serif" }}
      >
        <ThemeProvider>
          <TenantConfigProvider>
            <FeatureFlagsProvider>
              <AuthProvider>
                <ParticleBackground />
                <ScrollToTop />
                <MaintenanceGate />
                <NavbarClient />
                <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
                  {children}
                </Suspense>
              </AuthProvider>
            </FeatureFlagsProvider>
          </TenantConfigProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
